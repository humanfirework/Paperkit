// src/modules/workflows/templates.ts
// Ready-made workflow graphs shown on the empty canvas. Each node references
// a ModuleDef type from moduleRegistry; edges are expressed as node indices so
// the page can allocate fresh React Flow ids when loading.

export interface WorkflowTemplateNode {
  /** ModuleDef.type, e.g. "image.compress". */
  type: string;
  x: number;
  y: number;
  /** Overrides merged onto the ModuleDef's default params. */
  params?: Record<string, unknown>;
}

export interface WorkflowTemplateEdge {
  from: number;
  to: number;
  fromPort: string;
  toPort: string;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowTemplateNode[];
  edges: WorkflowTemplateEdge[];
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'image-compress',
    name: '图片压缩',
    description: '单张图片 → 压缩 → 保存到目录',
    nodes: [
      { type: 'io.file_single', x: 48, y: 40, params: { path: '' } },
      {
        type: 'image.compress',
        x: 48,
        y: 260,
        params: { quality: 70, output: '' },
      },
      { type: 'io.file_save', x: 48, y: 480, params: { output_dir: '' } },
    ],
    edges: [
      { from: 0, to: 1, fromPort: 'file', toPort: 'input' },
      { from: 1, to: 2, fromPort: 'output', toPort: 'files' },
    ],
  },
  {
    id: 'pdf-merge-save',
    name: 'PDF 合并并保存',
    description: '多个 PDF → 合并 → 复制到输出目录',
    nodes: [
      { type: 'io.file_input', x: 48, y: 40, params: { paths: '' } },
      {
        type: 'pdf.merge',
        x: 48,
        y: 260,
        params: { output: '' },
      },
      { type: 'io.file_save', x: 48, y: 480, params: { output_dir: '' } },
    ],
    edges: [
      { from: 0, to: 1, fromPort: 'files', toPort: 'inputs' },
      { from: 1, to: 2, fromPort: 'output', toPort: 'files' },
    ],
  },
  {
    id: 'image-convert-save',
    name: '图片批量转换',
    description: '多张图片 → 统一格式 → 保存',
    nodes: [
      { type: 'io.file_input', x: 48, y: 40, params: { paths: '' } },
      {
        type: 'image.convert',
        x: 48,
        y: 260,
        params: { format: 'png', quality: 90, output_dir: '' },
      },
      { type: 'io.file_save', x: 48, y: 480, params: { output_dir: '' } },
    ],
    edges: [
      { from: 0, to: 1, fromPort: 'files', toPort: 'inputs' },
      { from: 1, to: 2, fromPort: 'outputs', toPort: 'files' },
    ],
  },
  {
    id: 'video-to-audio',
    name: '视频提取音频',
    description: '单个视频 → 提取音轨 → 保存',
    nodes: [
      { type: 'io.file_single', x: 48, y: 40, params: { path: '' } },
      {
        type: 'video.to_audio',
        x: 48,
        y: 260,
        params: { format: 'mp3', output: '' },
      },
      { type: 'io.file_save', x: 48, y: 480, params: { output_dir: '' } },
    ],
    edges: [
      { from: 0, to: 1, fromPort: 'file', toPort: 'input' },
      { from: 1, to: 2, fromPort: 'output', toPort: 'files' },
    ],
  },
];
