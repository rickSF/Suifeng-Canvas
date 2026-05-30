use base64::{engine::general_purpose, Engine as _};
use reqwest::{multipart, Client};
use serde_json::{json, Value};
use std::path::Path;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::info;

use crate::ai::error::AIError;
use crate::ai::{
    AIProvider, GenerateRequest, ProviderTaskHandle, ProviderTaskPollResult, ProviderTaskSubmission,
};

const BASE_URL: &str = "https://www.runninghub.cn/openapi/v2";
const UPLOAD_URL: &str = "https://www.runninghub.cn/openapi/v2/media/upload/binary";
const QUERY_URL: &str = "https://www.runninghub.cn/openapi/v2/query";

const TEXT_TO_IMAGE_ENDPOINT: &str = "rhart-image-g-2/text-to-image";
const IMAGE_TO_IMAGE_ENDPOINT: &str = "rhart-image-g-2/image-to-image";
const VIDEO_ENDPOINT: &str = "rhart-video/sparkvideo-2.0-fast/multimodal-video";

const SUPPORTED_MODELS: &[&str] = &[
    TEXT_TO_IMAGE_ENDPOINT,
    IMAGE_TO_IMAGE_ENDPOINT,
    VIDEO_ENDPOINT,
];

pub struct RunningHubProvider {
    client: Client,
    api_key: Arc<RwLock<Option<String>>>,
}

impl RunningHubProvider {
    pub fn new() -> Self {
        Self {
            client: Client::new(),
            api_key: Arc::new(RwLock::new(None)),
        }
    }

    async fn api_key(&self) -> Result<String, AIError> {
        self.api_key
            .read()
            .await
            .clone()
            .ok_or_else(|| AIError::InvalidRequest("API key not set".to_string()))
    }

    fn normalize_model<'a>(&self, model: &'a str) -> &'a str {
        model.strip_prefix("runninghub/").unwrap_or(model)
    }

    async fn post_json(
        &self,
        api_key: &str,
        url: &str,
        body: Value,
    ) -> Result<Value, AIError> {
        let response = self
            .client
            .post(url)
            .header("Authorization", format!("Bearer {}", api_key))
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(AIError::Provider(format!(
                "RunningHub API error {}: {}",
                status, error_text
            )));
        }

        let value: Value = response.json().await?;
        let code = value.get("code").and_then(Value::as_i64).unwrap_or(0);
        if code != 0 {
            return Err(AIError::Provider(format!(
                "RunningHub API returned error: {}",
                value
            )));
        }

        Ok(value)
    }

    async fn submit_runninghub_task(
        &self,
        request: &GenerateRequest,
        endpoint: &str,
    ) -> Result<ProviderTaskSubmission, AIError> {
        let api_key = self.api_key().await?;
        let body = self.build_payload(&api_key, request, endpoint).await?;
        let url = format!("{}/{}", BASE_URL, endpoint);

        info!("[RunningHub Request] endpoint: {}, prompt: {}", endpoint, request.prompt);

        let response = self.post_json(&api_key, &url, body).await?;
        if response.get("status").and_then(Value::as_str) == Some("SUCCESS")
            && response.get("results").is_some()
        {
            let url = extract_result_url(&response).ok_or_else(|| {
                AIError::Provider(format!("No result URL in RunningHub response: {}", response))
            })?;
            return Ok(ProviderTaskSubmission::Succeeded(url.to_string()));
        }

        let task_id = response
            .get("taskId")
            .or_else(|| response.get("task_id"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|item| !item.is_empty())
            .ok_or_else(|| AIError::Provider(format!("No taskId in RunningHub response: {}", response)))?;

        Ok(ProviderTaskSubmission::Queued(ProviderTaskHandle {
            task_id: task_id.to_string(),
            metadata: Some(json!({ "endpoint": endpoint })),
        }))
    }

    async fn build_payload(
        &self,
        api_key: &str,
        request: &GenerateRequest,
        endpoint: &str,
    ) -> Result<Value, AIError> {
        let mut body = json!({
            "prompt": request.prompt.trim(),
        });

        if let Some(extra_params) = request.extra_params.as_ref() {
            for (key, value) in extra_params {
                body[key] = value.clone();
            }
        }

        match endpoint {
            TEXT_TO_IMAGE_ENDPOINT => {
                body["aspectRatio"] = json!(normalize_aspect_ratio(&request.aspect_ratio));
                body["resolution"] = json!(normalize_image_resolution(&request.size));
            }
            IMAGE_TO_IMAGE_ENDPOINT => {
                body["aspectRatio"] = json!(normalize_aspect_ratio(&request.aspect_ratio));
                body["resolution"] = json!(normalize_image_resolution(&request.size));
                body["imageUrls"] = json!(
                    self.resolve_image_inputs(api_key, request, false).await?
                );
            }
            VIDEO_ENDPOINT => {
                body["resolution"] = json!("720p");
                body["quality"] = json!("720p");
                let inputs = self.resolve_image_inputs(api_key, request, true).await?;
                if !inputs.is_empty() {
                    body["imageUrls"] = json!(inputs);
                }
            }
            _ => {}
        }

        Ok(body)
    }

    async fn resolve_image_inputs(
        &self,
        api_key: &str,
        request: &GenerateRequest,
        force_upload: bool,
    ) -> Result<Vec<String>, AIError> {
        let mut resolved = Vec::new();
        for image in request.reference_images.as_deref().unwrap_or(&[]) {
            let trimmed = image.trim();
            if trimmed.is_empty() {
                continue;
            }

            if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
                resolved.push(trimmed.to_string());
                continue;
            }

            if trimmed.starts_with("data:") && !force_upload {
                resolved.push(trimmed.to_string());
                continue;
            }

            if force_upload {
                resolved.push(self.upload_media(api_key, trimmed).await?);
            } else {
                resolved.push(local_image_to_data_uri(trimmed).await?);
            }
        }

        Ok(resolved)
    }

    async fn upload_media(&self, api_key: &str, source: &str) -> Result<String, AIError> {
        let bytes = if source.starts_with("data:") {
            decode_data_uri(source)?
        } else {
            tokio::fs::read(source).await?
        };

        let file_name = Path::new(source)
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("input.png")
            .to_string();
        let part = multipart::Part::bytes(bytes).file_name(file_name);
        let form = multipart::Form::new().part("file", part);

        let response = self
            .client
            .post(UPLOAD_URL)
            .header("Authorization", format!("Bearer {}", api_key))
            .multipart(form)
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(AIError::Provider(format!(
                "RunningHub upload error {}: {}",
                status, error_text
            )));
        }

        let value: Value = response.json().await?;
        if value.get("code").and_then(Value::as_i64).unwrap_or(0) != 0 {
            return Err(AIError::Provider(format!(
                "RunningHub upload returned error: {}",
                value
            )));
        }

        value
            .get("data")
            .and_then(|data| data.get("download_url").or_else(|| data.get("url")))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|url| !url.is_empty())
            .map(ToOwned::to_owned)
            .ok_or_else(|| AIError::Provider(format!("No upload URL in RunningHub response: {}", value)))
    }
}

impl Default for RunningHubProvider {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait::async_trait]
impl AIProvider for RunningHubProvider {
    fn name(&self) -> &str {
        "runninghub"
    }

    fn supports_model(&self, model: &str) -> bool {
        SUPPORTED_MODELS.contains(&self.normalize_model(model))
    }

    fn list_models(&self) -> Vec<String> {
        SUPPORTED_MODELS
            .iter()
            .map(|model| format!("runninghub/{}", model))
            .collect()
    }

    async fn set_api_key(&self, api_key: String) -> Result<(), AIError> {
        let mut key = self.api_key.write().await;
        *key = Some(api_key);
        Ok(())
    }

    fn supports_task_resume(&self) -> bool {
        true
    }

    async fn submit_task(&self, request: GenerateRequest) -> Result<ProviderTaskSubmission, AIError> {
        let endpoint = self.normalize_model(&request.model);
        self.submit_runninghub_task(&request, endpoint).await
    }

    async fn poll_task(&self, handle: ProviderTaskHandle) -> Result<ProviderTaskPollResult, AIError> {
        let api_key = self.api_key().await?;
        let response = self
            .post_json(&api_key, QUERY_URL, json!({ "taskId": handle.task_id }))
            .await?;

        normalize_poll_result(&response)
    }

    async fn generate(&self, request: GenerateRequest) -> Result<String, AIError> {
        match self.submit_task(request).await? {
            ProviderTaskSubmission::Succeeded(url) => Ok(url),
            ProviderTaskSubmission::Queued(handle) => loop {
                match self.poll_task(handle.clone()).await? {
                    ProviderTaskPollResult::Running => {
                        tokio::time::sleep(std::time::Duration::from_secs(5)).await;
                    }
                    ProviderTaskPollResult::Succeeded(url) => return Ok(url),
                    ProviderTaskPollResult::Failed(message) => {
                        return Err(AIError::TaskFailed(message));
                    }
                }
            },
        }
    }
}

fn normalize_poll_result(value: &Value) -> Result<ProviderTaskPollResult, AIError> {
    let status = value
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_ascii_uppercase();

    if status == "SUCCESS" {
        if let Some(url) = extract_result_url(value) {
            return Ok(ProviderTaskPollResult::Succeeded(url.to_string()));
        }
        return Ok(ProviderTaskPollResult::Failed(
            "RunningHub task succeeded but returned no result URL".to_string(),
        ));
    }

    if status == "FAILED" || status == "FAIL" {
        let message = value
            .get("errorMessage")
            .or_else(|| value.get("msg"))
            .and_then(Value::as_str)
            .unwrap_or("RunningHub task failed")
            .to_string();
        return Ok(ProviderTaskPollResult::Failed(message));
    }

    Ok(ProviderTaskPollResult::Running)
}

fn extract_result_url(value: &Value) -> Option<&str> {
    value
        .get("results")
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .and_then(|item| {
            item.get("url")
                .or_else(|| item.get("outputUrl"))
                .or_else(|| item.get("download_url"))
        })
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|url| !url.is_empty())
}

fn normalize_aspect_ratio(value: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        "auto".to_string()
    } else {
        trimmed.to_string()
    }
}

fn normalize_image_resolution(value: &str) -> String {
    match value {
        "4K" => "4k".to_string(),
        "2K" => "2k".to_string(),
        _ => "1k".to_string(),
    }
}

async fn local_image_to_data_uri(source: &str) -> Result<String, AIError> {
    if source.starts_with("data:") {
        return Ok(source.to_string());
    }

    let bytes = tokio::fs::read(source).await?;
    let mime = match Path::new(source)
        .extension()
        .and_then(|extension| extension.to_str())
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "image/png",
    };

    Ok(format!(
        "data:{};base64,{}",
        mime,
        general_purpose::STANDARD.encode(bytes)
    ))
}

fn decode_data_uri(source: &str) -> Result<Vec<u8>, AIError> {
    let payload = source
        .split_once(',')
        .map(|(_, payload)| payload)
        .ok_or_else(|| AIError::InvalidRequest("Invalid data URI".to_string()))?;
    general_purpose::STANDARD
        .decode(payload)
        .map_err(|error| AIError::InvalidRequest(format!("Invalid base64 data URI: {}", error)))
}
