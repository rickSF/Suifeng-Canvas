use reqwest::Client;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::info;

use crate::ai::error::AIError;
use crate::ai::{
    AIProvider, GenerateRequest, ProviderTaskHandle, ProviderTaskPollResult, ProviderTaskSubmission,
};

const BASE_URL: &str = "https://api.bjhuiqu.net";

const IMAGE_MODELS: &[&str] = &["gpt-image-2", "即梦-5.0"];
const VIDEO_MODELS: &[&str] = &[
    "grok-video-3-pro-10s",
    "doubao-seedance-2-0-fast-260128",
    "Seedance 2.0-fast-10s",
    "Seedance 2.0-fast-15s",
    "sora-2",
];
const TEXT_MODELS: &[&str] = &[
    "gemini-3.1-pro-preview",
    "gpt-5.4-high",
    "claude-opus-4-7",
    "glm-5.1",
    "gpt-5.5",
];

#[derive(Debug, Deserialize)]
struct HuiquResponse {
    choices: Vec<HuiquChoice>,
}

#[derive(Debug, Deserialize)]
struct HuiquChoice {
    message: HuquMessage,
}

#[derive(Debug, Deserialize)]
struct HuquMessage {
    content: String,
}

#[derive(Debug, Deserialize)]
struct HuiquImageResponse {
    data: Vec<HuiquImageItem>,
}

#[derive(Debug, Deserialize)]
struct HuiquImageItem {
    url: Option<String>,
    b64_json: Option<String>,
}

pub struct HuiquProvider {
    client: Client,
    api_key: Arc<RwLock<Option<String>>>,
}

impl HuiquProvider {
    pub fn new() -> Self {
        Self {
            client: Client::new(),
            api_key: Arc::new(RwLock::new(None)),
        }
    }

    pub async fn set_api_key(&self, api_key: String) {
        let mut key = self.api_key.write().await;
        *key = Some(api_key);
    }

    pub async fn get_api_key(&self) -> Option<String> {
        let key = self.api_key.read().await;
        key.clone()
    }
}

impl Default for HuiquProvider {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait::async_trait]
impl AIProvider for HuiquProvider {
    fn name(&self) -> &str {
        "huiqu"
    }

    fn supports_model(&self, model: &str) -> bool {
        let m = model.strip_prefix("huiqu/").unwrap_or(model);
        TEXT_MODELS.contains(&m) || IMAGE_MODELS.contains(&m) || VIDEO_MODELS.contains(&m)
    }

    fn list_models(&self) -> Vec<String> {
        vec![
            "huiqu/gemini-3.1-pro-preview".to_string(),
            "huiqu/gpt-5.4-high".to_string(),
            "huiqu/claude-opus-4-7".to_string(),
            "huiqu/glm-5.1".to_string(),
            "huiqu/gpt-5.5".to_string(),
            "huiqu/gpt-image-2".to_string(),
            "huiqu/即梦-5.0".to_string(),
            "huiqu/doubao-seedance-2-0-fast-260128".to_string(),
            "huiqu/grok-video-3-pro-10s".to_string(),
            "huiqu/sora-2".to_string(),
        ]
    }

    async fn set_api_key(&self, api_key: String) -> Result<(), AIError> {
        HuiquProvider::set_api_key(self, api_key).await;
        Ok(())
    }

    fn supports_task_resume(&self) -> bool {
        true
    }

    async fn submit_task(&self, request: GenerateRequest) -> Result<ProviderTaskSubmission, AIError> {
        let model = request.model.strip_prefix("huiqu/").unwrap_or(&request.model);
        if VIDEO_MODELS.contains(&model) {
            let task_id = self.submit_video_task(&request, model).await?;
            return Ok(ProviderTaskSubmission::Queued(ProviderTaskHandle {
                task_id,
                metadata: Some(json!({ "model": model })),
            }));
        }

        let result = self.generate(request).await?;
        Ok(ProviderTaskSubmission::Succeeded(result))
    }

    async fn poll_task(&self, handle: ProviderTaskHandle) -> Result<ProviderTaskPollResult, AIError> {
        let key = self.api_key.read().await;
        let api_key = key
            .as_ref()
            .ok_or_else(|| AIError::InvalidRequest("API key not set".to_string()))?;

        let endpoint = format!("{}/v1/video/generations/{}", BASE_URL, handle.task_id);
        let response = self
            .client
            .get(&endpoint)
            .header("Authorization", format!("Bearer {}", api_key))
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(AIError::Provider(format!(
                "Huiqu video poll API error {}: {}",
                status, error_text
            )));
        }

        let result: Value = response.json().await?;
        normalize_video_poll_result(&result)
    }

    async fn generate(&self, request: GenerateRequest) -> Result<String, AIError> {
        let key = self.api_key.read().await;
        let api_key = key
            .as_ref()
            .ok_or_else(|| AIError::InvalidRequest("API key not set".to_string()))?;

        let model = request.model.strip_prefix("huiqu/").unwrap_or(&request.model);
        let prompt = &request.prompt;

        info!("[Huiqu Request] model: {}, prompt: {}", model, prompt);

        if IMAGE_MODELS.contains(&model) {
            return self.generate_image(&request, model, api_key).await;
        }

        if VIDEO_MODELS.contains(&model) {
            let task_id = self.submit_video_task(&request, model).await?;
            loop {
                let poll_result = self
                    .poll_task(ProviderTaskHandle {
                        task_id: task_id.clone(),
                        metadata: Some(json!({ "model": model })),
                    })
                    .await?;
                match poll_result {
                    ProviderTaskPollResult::Running => {
                        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
                    }
                    ProviderTaskPollResult::Succeeded(url) => return Ok(url),
                    ProviderTaskPollResult::Failed(message) => {
                        return Err(AIError::TaskFailed(message));
                    }
                }
            }
        }

        let messages = vec![json!({"role": "user", "content": prompt})];
        let body = json!({"model": model, "messages": messages});
        let endpoint = format!("{}/v1/chat/completions", BASE_URL);

        // Text and image models use regular JSON response
        let response = self
            .client
            .post(&endpoint)
            .header("Authorization", format!("Bearer {}", api_key))
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(AIError::Provider(format!(
                "Huiqu API error {}: {}",
                status, error_text
            )));
        }

        let result: HuiquResponse = response.json().await?;

        result
            .choices
            .first()
            .map(|choice| {
                let content = choice.message.content.trim();
                // Extract URL from markdown image syntax: ![image](url)
                if content.starts_with("![image](") && content.ends_with(")") {
                    let start = content.find("](").map(|i| i + 2).unwrap_or(0);
                    let end = content.len() - 1;
                    content[start..end].to_string()
                } else {
                    content.to_string()
                }
            })
            .filter(|content| !content.is_empty())
            .ok_or_else(|| AIError::Provider("No content in Huiqu response".to_string()))
    }
}

impl HuiquProvider {
    async fn generate_image(
        &self,
        request: &GenerateRequest,
        model: &str,
        api_key: &str,
    ) -> Result<String, AIError> {
        let endpoint = format!("{}/v1/images/generations", BASE_URL);
        let prompt = build_visual_prompt(&request.prompt, &request.size, &request.aspect_ratio);
        let body = json!({
            "model": model,
            "prompt": prompt,
            "n": 1,
            "size": "auto",
            "response_format": "url"
        });

        let response = self
            .client
            .post(&endpoint)
            .header("Authorization", format!("Bearer {}", api_key))
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(AIError::Provider(format!(
                "Huiqu image API error {}: {}",
                status, error_text
            )));
        }

        let result: HuiquImageResponse = response.json().await?;
        let first = result
            .data
            .first()
            .ok_or_else(|| AIError::Provider("No image data in Huiqu response".to_string()))?;

        if let Some(url) = first.url.as_deref().map(str::trim).filter(|url| !url.is_empty()) {
            return Ok(url.to_string());
        }

        if let Some(payload) = first
            .b64_json
            .as_deref()
            .map(str::trim)
            .filter(|payload| !payload.is_empty())
        {
            return Ok(format!("data:image/png;base64,{}", payload));
        }

        Err(AIError::Provider(
            "No image URL found in Huiqu response".to_string(),
        ))
    }

    async fn submit_video_task(
        &self,
        request: &GenerateRequest,
        model: &str,
    ) -> Result<String, AIError> {
        let key = self.api_key.read().await;
        let api_key = key
            .as_ref()
            .ok_or_else(|| AIError::InvalidRequest("API key not set".to_string()))?;

        let endpoint = format!("{}/v1/video/generations", BASE_URL);
        let mut body = json!({
            "model": model,
            "prompt": build_video_prompt(&request.prompt, &request.aspect_ratio)
        });

        if let Some(duration) = resolve_video_duration(model) {
            body["duration"] = json!(duration);
        }

        if let Some(image) = request
            .reference_images
            .as_ref()
            .and_then(|items| items.first())
            .map(String::as_str)
            .map(str::trim)
            .filter(|item| !item.is_empty())
        {
            body["image"] = json!(image);
        }

        if let Some(extra_params) = request.extra_params.as_ref() {
            let mut metadata = serde_json::Map::new();
            for (key, value) in extra_params {
                if key == "seed" {
                    body["seed"] = value.clone();
                } else {
                    metadata.insert(key.clone(), value.clone());
                }
            }
            if !metadata.is_empty() {
                body["metadata"] = Value::Object(metadata);
            }
        }

        let response = self
            .client
            .post(&endpoint)
            .header("Authorization", format!("Bearer {}", api_key))
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await?;

        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(AIError::Provider(format!(
                "Huiqu video API error {}: {}",
                status, error_text
            )));
        }

        let result: Value = response.json().await?;
        let task_id = extract_video_task_id(&result).ok_or_else(|| {
            AIError::Provider(format!("No video task id in Huiqu response: {}", result))
        })?;
        if task_id.trim().is_empty() {
            return Err(AIError::Provider(
                "No video task id in Huiqu response".to_string(),
            ));
        }
        Ok(task_id)
    }
}

fn build_visual_prompt(prompt: &str, size: &str, aspect_ratio: &str) -> String {
    let mut parts = vec![prompt.trim().to_string()];
    let normalized_size = size.trim();
    let normalized_ratio = aspect_ratio.trim();
    if !normalized_size.is_empty() || (!normalized_ratio.is_empty() && normalized_ratio != "auto") {
        parts.push(format!(
            "画幅要求：目标清晰度为{}，目标比例为{}，请按这个要求构图，不要在画面中出现尺寸或比例文字。",
            if normalized_size.is_empty() { "auto" } else { normalized_size },
            if normalized_ratio.is_empty() { "auto" } else { normalized_ratio }
        ));
    }
    parts.join("\n\n")
}

fn build_video_prompt(prompt: &str, aspect_ratio: &str) -> String {
    let normalized_ratio = aspect_ratio.trim();
    if normalized_ratio.is_empty() || normalized_ratio == "auto" {
        return prompt.trim().to_string();
    }

    format!(
        "{}\n\n画幅要求：目标比例为{}，请按这个宽高比例构图，不要在画面中出现比例文字。",
        prompt.trim(),
        normalized_ratio
    )
}

fn resolve_video_duration(model: &str) -> Option<u8> {
    if model == "grok-video-3-pro-10s" {
        return None;
    }

    if model.contains("5s") {
        Some(5)
    } else if model.contains("15s") {
        Some(15)
    } else {
        Some(10)
    }
}

fn extract_video_task_id(value: &Value) -> Option<String> {
    value
        .get("task_id")
        .or_else(|| value.get("id"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(ToOwned::to_owned)
        .or_else(|| {
            value
                .get("data")
                .and_then(|data| {
                    data.get("task_id")
                        .or_else(|| data.get("id"))
                        .and_then(Value::as_str)
                })
                .map(str::trim)
                .filter(|item| !item.is_empty())
                .map(ToOwned::to_owned)
        })
}

fn normalize_video_poll_result(value: &Value) -> Result<ProviderTaskPollResult, AIError> {
    let result = value.get("data").filter(|data| data.is_object()).unwrap_or(value);
    let nested_result = result
        .get("data")
        .filter(|data| data.is_object())
        .unwrap_or(result);

    let status = result
        .get("status")
        .or_else(|| nested_result.get("status"))
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_ascii_lowercase();

    if matches!(
        status.as_str(),
        "queued" | "running" | "in_progress" | "processing" | "pending"
    ) {
        return Ok(ProviderTaskPollResult::Running);
    }

    if matches!(status.as_str(), "completed" | "succeeded" | "success" | "done") {
        if let Some(url) = extract_video_url(result).or_else(|| extract_video_url(nested_result)) {
            return Ok(ProviderTaskPollResult::Succeeded(url.to_string()));
        }
        return Ok(ProviderTaskPollResult::Failed(
            "Video completed but no URL was returned".to_string(),
        ));
    }

    let message = result
        .get("fail_reason")
        .or_else(|| result.get("error"))
        .or_else(|| result.get("message"))
        .and_then(|value| {
            if value.is_string() {
                value.as_str().map(ToOwned::to_owned)
            } else if value.is_null() {
                None
            } else {
                Some(value.to_string())
            }
        })
        .filter(|message| !message.trim().is_empty())
        .unwrap_or_else(|| format!("Video generation failed with status {}", status));
    Ok(ProviderTaskPollResult::Failed(message))
}

fn extract_video_url(value: &Value) -> Option<&str> {
    for key in ["url", "video_url", "output_url", "result_url"] {
        if let Some(url) = value
            .get(key)
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|url| url.starts_with("http://") || url.starts_with("https://"))
        {
            return Some(url);
        }
    }

    if let Some(metadata_url) = value
        .get("metadata")
        .and_then(|metadata| metadata.get("url"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|url| url.starts_with("http://") || url.starts_with("https://"))
    {
        return Some(metadata_url);
    }

    if let Some(array) = value.get("data").and_then(Value::as_array) {
        for item in array {
            if let Some(url) = extract_video_url(item) {
                return Some(url);
            }
        }
    }

    if let Some(array) = value.get("output").and_then(Value::as_array) {
        for item in array {
            if let Some(url) = extract_video_url(item) {
                return Some(url);
            }
        }
    }

    None
}
