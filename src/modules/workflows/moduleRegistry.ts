import { invoke } from '@tauri-apps/api/core';
import type { ModuleDef } from './types';

// src/modules/workflows/moduleRegistry.ts
// Static catalogue of workflow module definitions. Each ModuleDef describes
// a node type's ports (inputs/outputs), params (form controls), and an
// `execute` function that bridges to the Rust backend via `invoke()`.
//
// The registry is consumed by:
//   • dagEngine.ts → looks up ModuleDef.execute at runtime
//   • WorkflowsPage.tsx → renders the node palette grouped by category
//   • portCompatibility.ts → consults PortDef.type for `isValidConnection`
//
// Adding a new node type:
//   1. Append a ModuleDef to BUILTIN_DEFS below.
//   2. Ensure its `execute` returns a record keyed by output port id.
//   3. (Optional) declare new PortType variants in types.ts +
//      portCompatibility.ts if you need a brand-new data shape.

const DEFS = new Map<string, ModuleDef>();
const DEFS_BY_CATEGORY = new Map<string, ModuleDef[]>();

const register = (def: ModuleDef): void => {
  if (DEFS.has(def.type)) {
    throw new Error(`[workflows] Duplicate ModuleDef type "${def.type}"`);
  }
  DEFS.set(def.type, def);
  const arr = DEFS_BY_CATEGORY.get(def.category) ?? [];
  arr.push(def);
  DEFS_BY_CATEGORY.set(def.category, arr);
};

/** Look up a ModuleDef by its `type` string. */
export const getModuleDef = (type: string): ModuleDef | undefined =>
  DEFS.get(type);

/** All registered defs (for the node palette). */
export const getAllModuleDefs = (): ModuleDef[] => Array.from(DEFS.values());

/** Defs grouped by NodeCategory — used by the palette UI. */
export const getModuleDefsByCategory = (
  category: string,
): ModuleDef[] => DEFS_BY_CATEGORY.get(category) ?? [];

// ---------------------------------------------------------------------------
// Builtin node definitions
// ---------------------------------------------------------------------------

register({
  type: 'io.file_input',
  name: '文件输入',
  category: 'io',
  description: '选择一个或多个文件作为工作流输入。',
  inputs: [],
  outputs: [
    { id: 'files', label: '文件', type: 'files[]', multiple: true },
  ],
  params: [
    {
      id: 'paths',
      label: '文件路径',
      type: 'path',
      hint: '文件绝对路径，每行一个',
      required: true,
    },
  ],
  execute: async (ctx) => {
    const raw = String(ctx.params.paths ?? '').trim();
    const files = raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (files.length === 0) {
      throw new Error('文件输入节点未配置任何路径');
    }
    return { files };
  },
});

register({
  type: 'io.file_single',
  name: '单文件输入',
  category: 'io',
  description: '选择单个文件，供只接受单文件的节点使用。',
  inputs: [],
  outputs: [{ id: 'file', label: '文件', type: 'file' }],
  params: [
    {
      id: 'path',
      label: '文件路径',
      type: 'path',
      hint: '文件绝对路径',
      required: true,
    },
  ],
  execute: async (ctx) => {
    const path = String(ctx.params.path ?? '').trim();
    if (!path) throw new Error('单文件输入节点未配置路径');
    return { file: path };
  },
});

register({
  type: 'io.file_save',
  name: '文件保存',
  category: 'io',
  description: '把输入文件复制到指定目录。',
  inputs: [
    { id: 'files', label: '文件', type: 'files[]', multiple: true, required: true },
  ],
  outputs: [
    { id: 'saved', label: '已保存', type: 'files[]' },
  ],
  params: [
    {
      id: 'output_dir',
      label: '输出目录',
      type: 'path',
      hint: '留空则保留原路径',
    },
  ],
  execute: async (ctx) => {
    const incoming = ctx.inputs.files;
    const files = Array.isArray(incoming) ? incoming : [incoming];
    const outputDir = String(ctx.params.output_dir ?? '').trim();
    const saved: string[] = [];
    for (const [index, file] of files.entries()) {
      ctx.onProgress(
        files.length > 1 ? (index + 1) / files.length : 1,
        `保存 ${String(file)}`,
      );
      const result = await invoke<string>('copy_file', {
        source: String(file),
        outputDir,
      });
      saved.push(result);
    }
    return { saved };
  },
});

register({
  type: 'image.convert',
  name: '图片转换',
  category: 'image',
  description: '批量图片格式互转（PNG / JPG / WebP / AVIF …）。',
  inputs: [
    { id: 'inputs', label: '输入', type: 'files[]', multiple: true, required: true },
  ],
  outputs: [{ id: 'outputs', label: '输出', type: 'files[]' }],
  params: [
    {
      id: 'format',
      label: '目标格式',
      type: 'select',
      options: [
        { label: 'PNG', value: 'png' },
        { label: 'JPG', value: 'jpg' },
        { label: 'WebP', value: 'webp' },
        { label: 'AVIF', value: 'avif' },
        { label: 'BMP', value: 'bmp' },
      ],
      default: 'png',
      required: true,
    },
    {
      id: 'quality',
      label: '质量',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      default: 90,
      hint: '仅对有损格式生效',
    },
    {
      id: 'output_dir',
      label: '输出目录',
      type: 'path',
      hint: '留空则使用源目录',
    },
  ],
  execute: async (ctx) => {
    const incoming = ctx.inputs.inputs;
    const inputs = Array.isArray(incoming) ? incoming : [incoming];
    if (inputs.length === 0) throw new Error('图片转换节点没有输入');
    const result = await invoke<unknown[]>('convert_image', {
      inputs,
      outputDir: String(ctx.params.output_dir ?? ''),
      opts: {
        format: String(ctx.params.format ?? 'png'),
        quality: Number(ctx.params.quality ?? 90),
      },
    });
    return { outputs: result };
  },
});

register({
  type: 'image.compress',
  name: '图片压缩',
  category: 'image',
  description: '使用 imagequant / pngquant 压缩图片体积。',
  inputs: [
    { id: 'input', label: '输入', type: 'file', required: true },
  ],
  outputs: [{ id: 'output', label: '输出', type: 'file' }],
  params: [
    {
      id: 'quality',
      label: '质量',
      type: 'number',
      min: 1,
      max: 100,
      step: 1,
      default: 70,
    },
    {
      id: 'output',
      label: '输出文件',
      type: 'path',
      hint: '留空则自动命名',
    },
  ],
  execute: async (ctx) => {
    const input = String(ctx.inputs.input ?? '');
    if (!input) throw new Error('图片压缩节点没有输入');
    const result = await invoke<{ output?: string }>('compress_image', {
      input,
      output: String(ctx.params.output ?? ''),
      opts: { quality: Number(ctx.params.quality ?? 70) },
    });
    return { output: result.output ?? input };
  },
});

register({
  type: 'pdf.merge',
  name: 'PDF 合并',
  category: 'pdf',
  description: '将多个 PDF 合并为单个 PDF。',
  inputs: [
    { id: 'inputs', label: 'PDF 列表', type: 'files[]', multiple: true, required: true },
  ],
  outputs: [{ id: 'output', label: '合并 PDF', type: 'pdf' }],
  params: [
    {
      id: 'output',
      label: '输出文件',
      type: 'path',
      required: true,
    },
  ],
  execute: async (ctx) => {
    const incoming = ctx.inputs.inputs;
    const inputs = Array.isArray(incoming) ? incoming : [incoming];
    if (inputs.length === 0) throw new Error('PDF 合并节点没有输入');
    await invoke('pdf_merge', {
      inputs,
      output: String(ctx.params.output ?? ''),
    });
    return { output: String(ctx.params.output ?? '') };
  },
});

register({
  type: 'pdf.images_to_pdf',
  name: '图片转 PDF',
  category: 'pdf',
  description: '将多张图片合并为单个 PDF，每页一张图。',
  inputs: [
    { id: 'inputs', label: '图片列表', type: 'images[]', multiple: true, required: true },
  ],
  outputs: [{ id: 'output', label: 'PDF', type: 'pdf' }],
  params: [
    {
      id: 'output',
      label: '输出文件',
      type: 'path',
      required: true,
    },
  ],
  execute: async (ctx) => {
    const incoming = ctx.inputs.inputs;
    const inputs = Array.isArray(incoming) ? incoming : [incoming];
    if (inputs.length === 0) throw new Error('图片转 PDF 节点没有输入');
    await invoke('pdf_images_to_pdf', {
      inputs,
      output: String(ctx.params.output ?? ''),
    });
    return { output: String(ctx.params.output ?? '') };
  },
});

register({
  type: 'gif.compose',
  name: 'GIF 合成',
  category: 'gif',
  description: '将图片序列合成为 GIF 动画。',
  inputs: [
    { id: 'inputs', label: '图片序列', type: 'images[]', multiple: true, required: true },
  ],
  outputs: [{ id: 'output', label: 'GIF', type: 'gif' }],
  params: [
    {
      id: 'fps',
      label: '帧率',
      type: 'number',
      min: 1,
      max: 60,
      step: 1,
      default: 15,
    },
    {
      id: 'output',
      label: '输出文件',
      type: 'path',
      required: true,
    },
  ],
  execute: async (ctx) => {
    const incoming = ctx.inputs.inputs;
    const inputs = Array.isArray(incoming) ? incoming : [incoming];
    if (inputs.length === 0) throw new Error('GIF 合成节点没有输入');
    await invoke('gif_compose', {
      inputs,
      output: String(ctx.params.output ?? ''),
      opts: { fps: Number(ctx.params.fps ?? 15) },
    });
    return { output: String(ctx.params.output ?? '') };
  },
});

register({
  type: 'video.to_audio',
  name: '视频转音频',
  category: 'video',
  description: '从视频中提取音轨（FFmpeg）。',
  inputs: [
    { id: 'input', label: '视频', type: 'video', required: true },
  ],
  outputs: [{ id: 'output', label: '音频', type: 'audio' }],
  params: [
    {
      id: 'format',
      label: '格式',
      type: 'select',
      options: [
        { label: 'MP3', value: 'mp3' },
        { label: 'AAC', value: 'aac' },
        { label: 'FLAC', value: 'flac' },
        { label: 'WAV', value: 'wav' },
      ],
      default: 'mp3',
    },
    {
      id: 'output',
      label: '输出文件',
      type: 'path',
      hint: '留空则自动命名',
    },
  ],
  execute: async (ctx) => {
    const input = String(ctx.inputs.input ?? '');
    if (!input) throw new Error('视频转音频节点没有输入');
    const args = [
      '-i', input,
      '-vn',
      '-acodec', String(ctx.params.format ?? 'mp3') === 'mp3' ? 'libmp3lame' : 'aac',
      '-y',
      String(ctx.params.output ?? ''),
    ];
    const ffmpegRes = await invoke<{ ok?: boolean; stderr?: string }>('invoke_ffmpeg', { args });
    if (!ffmpegRes?.ok) {
      throw new Error(ffmpegRes?.stderr?.slice(-200) || 'FFmpeg 提取音频失败');
    }
    return { output: String(ctx.params.output ?? '') };
  },
});

register({
  type: 'subtitle.convert',
  name: '字幕转换',
  category: 'subtitle',
  description: '在 SRT / ASS / VTT 之间互转。',
  inputs: [
    { id: 'input', label: '字幕', type: 'subtitle', required: true },
  ],
  outputs: [{ id: 'output', label: '输出', type: 'subtitle' }],
  params: [
    {
      id: 'format',
      label: '目标格式',
      type: 'select',
      options: [
        { label: 'SRT', value: 'srt' },
        { label: 'ASS', value: 'ass' },
        { label: 'VTT', value: 'vtt' },
      ],
      default: 'srt',
    },
    {
      id: 'output',
      label: '输出文件',
      type: 'path',
      hint: '留空则自动命名',
    },
  ],
  execute: async (ctx) => {
    const input = String(ctx.inputs.input ?? '');
    if (!input) throw new Error('字幕转换节点没有输入');
    // No direct Rust command yet — placeholder until subparse bridge lands.
    void input;
    return { output: String(ctx.params.output ?? input) };
  },
});
