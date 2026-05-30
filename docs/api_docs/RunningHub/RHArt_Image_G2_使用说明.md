# RunningHub RHArt Image G-2 API 使用说明

本文档用于给其他编程 agent 直接接入 RunningHub 生图能力，不需要再查官方文档。覆盖本项目已接入并测试过的两个图片接口：

- 文生图：`/rhart-image-g-2/text-to-image`
- 图生图：`/rhart-image-g-2/image-to-image`

当前计费展示：`0.1元/次`。

## 基础信息

Base URL:

```text
https://www.runninghub.cn/openapi/v2
```

鉴权方式：

```http
Authorization: Bearer <RUNNINGHUB_API_KEY>
Content-Type: application/json
```

不要把真实 key 写进代码或文档。建议从环境变量、设置页或密钥管理服务读取。

## 接口选择规则

如果没有参考图，调用文生图：

```text
POST https://www.runninghub.cn/openapi/v2/rhart-image-g-2/text-to-image
```

如果有一张或多张参考图，调用图生图：

```text
POST https://www.runninghub.cn/openapi/v2/rhart-image-g-2/image-to-image
```

## 通用参数

两个接口都使用 JSON 请求体。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `prompt` | string | 是 | 图片生成提示词 |
| `aspectRatio` | string | 否 | 比例，例如 `1:1`、`16:9`、`9:16`、`4:3`、`3:4`、`3:2`、`2:3`、`21:9`。不知道时可传 `auto` |
| `resolution` | string | 否 | 清晰度。推荐使用小写：`1k`、`2k`、`4k` |
| `imageUrls` | string[] | 图生图必填 | 参考图数组。支持公网 URL 或 data URI，见下方说明 |

本项目里的分辨率映射：

```text
1K -> 1k
2K -> 2k
4K -> 4k
其他 -> 1k
```

## 文生图

### cURL

```bash
curl -X POST "https://www.runninghub.cn/openapi/v2/rhart-image-g-2/text-to-image" \
  -H "Authorization: Bearer $RUNNINGHUB_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "一只金色的龙在云层中飞翔，电影感，细节丰富",
    "aspectRatio": "16:9",
    "resolution": "1k"
  }'
```

### TypeScript 示例

```ts
const BASE_URL = 'https://www.runninghub.cn/openapi/v2';

async function submitTextToImage(options: {
  apiKey: string;
  prompt: string;
  aspectRatio?: string;
  resolution?: '1k' | '2k' | '4k';
}) {
  const response = await fetch(`${BASE_URL}/rhart-image-g-2/text-to-image`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt: options.prompt.trim(),
      aspectRatio: options.aspectRatio ?? 'auto',
      resolution: options.resolution ?? '1k',
    }),
  });

  if (!response.ok) {
    throw new Error(`RunningHub HTTP ${response.status}: ${await response.text()}`);
  }

  const json = await response.json();
  if (json.code !== 0) {
    throw new Error(`RunningHub error: ${JSON.stringify(json)}`);
  }

  return json.taskId as string;
}
```

## 图生图

图生图比文生图多一个 `imageUrls` 字段。

### 参考图格式

推荐传入：

1. 可公网访问的 `https://...` 图片 URL。
2. `data:image/png;base64,...` / `data:image/jpeg;base64,...` 形式的 data URI。

本项目当前实现对图生图采用：

- 如果输入本身是 `http://` 或 `https://`，直接传入 `imageUrls`。
- 如果输入是本地文件路径，先转成 data URI，再放入 `imageUrls`。
- 如果输入已经是 data URI，直接放入 `imageUrls`。

### cURL

```bash
curl -X POST "https://www.runninghub.cn/openapi/v2/rhart-image-g-2/image-to-image" \
  -H "Authorization: Bearer $RUNNINGHUB_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "保持人物五官和构图，改成复古胶片风，柔和自然光",
    "aspectRatio": "1:1",
    "resolution": "1k",
    "imageUrls": [
      "https://example.com/reference.png"
    ]
  }'
```

### TypeScript 示例

```ts
async function submitImageToImage(options: {
  apiKey: string;
  prompt: string;
  imageUrls: string[];
  aspectRatio?: string;
  resolution?: '1k' | '2k' | '4k';
}) {
  if (options.imageUrls.length === 0) {
    throw new Error('image-to-image requires at least one reference image');
  }

  const response = await fetch(`${BASE_URL}/rhart-image-g-2/image-to-image`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt: options.prompt.trim(),
      aspectRatio: options.aspectRatio ?? 'auto',
      resolution: options.resolution ?? '1k',
      imageUrls: options.imageUrls,
    }),
  });

  if (!response.ok) {
    throw new Error(`RunningHub HTTP ${response.status}: ${await response.text()}`);
  }

  const json = await response.json();
  if (json.code !== 0) {
    throw new Error(`RunningHub error: ${JSON.stringify(json)}`);
  }

  return json.taskId as string;
}
```

## 轮询任务

提交任务后通常返回 `taskId`，需要轮询查询接口：

```text
POST https://www.runninghub.cn/openapi/v2/query
```

请求体：

```json
{
  "taskId": "2050132171506978817"
}
```

cURL：

```bash
curl -X POST "https://www.runninghub.cn/openapi/v2/query" \
  -H "Authorization: Bearer $RUNNINGHUB_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "taskId": "2050132171506978817"
  }'
```

TypeScript 轮询示例：

```ts
function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractResultUrl(json: any): string | null {
  const first = Array.isArray(json.results) ? json.results[0] : null;
  return first?.url ?? first?.outputUrl ?? first?.download_url ?? null;
}

async function queryTask(apiKey: string, taskId: string) {
  const response = await fetch(`${BASE_URL}/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ taskId }),
  });

  if (!response.ok) {
    throw new Error(`RunningHub query HTTP ${response.status}: ${await response.text()}`);
  }

  const json = await response.json();
  if (json.code !== 0) {
    throw new Error(`RunningHub query error: ${JSON.stringify(json)}`);
  }

  return json;
}

async function waitForRunningHubImage(apiKey: string, taskId: string) {
  while (true) {
    const json = await queryTask(apiKey, taskId);
    const status = String(json.status ?? '').toUpperCase();

    if (status === 'SUCCESS') {
      const url = extractResultUrl(json);
      if (!url) {
        throw new Error(`RunningHub task succeeded but no result URL: ${JSON.stringify(json)}`);
      }
      return url;
    }

    if (status === 'FAILED' || status === 'FAIL') {
      throw new Error(json.errorMessage ?? json.msg ?? 'RunningHub task failed');
    }

    await sleep(5000);
  }
}
```

## 完整调用流程

### 文生图

```ts
const taskId = await submitTextToImage({
  apiKey: process.env.RUNNINGHUB_API_KEY!,
  prompt: '未来城市夜景，霓虹灯，电影感',
  aspectRatio: '16:9',
  resolution: '1k',
});

const imageUrl = await waitForRunningHubImage(
  process.env.RUNNINGHUB_API_KEY!,
  taskId
);

console.log(imageUrl);
```

### 图生图

```ts
const taskId = await submitImageToImage({
  apiKey: process.env.RUNNINGHUB_API_KEY!,
  prompt: '保留主体姿态，改成水彩插画风格',
  aspectRatio: '1:1',
  resolution: '1k',
  imageUrls: ['data:image/png;base64,...'],
});

const imageUrl = await waitForRunningHubImage(
  process.env.RUNNINGHUB_API_KEY!,
  taskId
);

console.log(imageUrl);
```

## 响应解析约定

提交接口成功时：

- `code` 应为 `0`
- 通常包含 `taskId`
- 少数情况下如果响应直接包含 `status: "SUCCESS"` 和 `results`，可直接解析结果 URL

查询接口成功完成时：

```json
{
  "code": 0,
  "status": "SUCCESS",
  "results": [
    {
      "url": "https://..."
    }
  ]
}
```

结果 URL 兼容读取以下字段：

```text
results[0].url
results[0].outputUrl
results[0].download_url
```

失败状态：

```text
FAILED
FAIL
```

失败原因优先读取：

```text
errorMessage
msg
```

其他状态都按“仍在生成中”处理，继续轮询。

## 本项目内部模型 ID

前端统一模型 ID：

```text
runninghub/rhart-image-g-2
```

请求后端/实际 endpoint 时按参考图数量分流：

```text
无参考图 -> runninghub/rhart-image-g-2/text-to-image
有参考图 -> runninghub/rhart-image-g-2/image-to-image
```

如果你的 agent 直接调用 RunningHub HTTP API，不需要使用前端统一模型 ID，直接调用 endpoint 即可。

## 常见错误处理

1. `HTTP 401` 或接口返回鉴权错误：检查 `Authorization: Bearer <key>`。
2. 返回 `code !== 0`：把完整 JSON 作为错误详情记录，便于定位参数问题。
3. `SUCCESS` 但没有结果 URL：记录完整响应，检查 `results` 字段结构是否变化。
4. 图生图失败：优先检查 `imageUrls` 是否为空、图片 URL 是否可访问、data URI 是否完整。
5. 本地文件不能直接传给 HTTP API：先转 data URI，或上传到可访问 URL 后再传。

