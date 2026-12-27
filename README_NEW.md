# 格式转换工具 - 现代化版本

一个功能强大的格式转换工具，支持图片格式转换、MPKG视频提取和NCM音乐解密。

## ✨ 新功能特性

### 🎨 现代化UI设计
- **暗黑模式支持**：支持亮色/暗黑主题切换，保护眼睛
- **流畅动画效果**：平滑的过渡动画，提升用户体验
- **响应式布局**：自适应窗口大小，支持边缘缩放
- **毛玻璃效果**：现代化的视觉效果

### 🛠️ 代码架构优化
- **模块化设计**：代码拆分为独立模块，便于维护
- **设计系统**：统一的设计规范，确保视觉一致性
- **组件库**：可复用的UI组件，提高开发效率
- **配置管理**：自动保存和加载用户设置

### 📁 项目结构

```
MusicConvert/
├── main.py                    # 应用程序入口
├── requirements.txt           # Python依赖
├── ui/                        # 用户界面层
│   ├── __init__.py           # 模块导出
│   ├── design_system.py      # 设计系统（颜色、字体、间距）
│   ├── widgets.py            # 自定义UI组件库
│   ├── workers.py            # 后台工作线程
│   ├── splash_screen.py      # 启动画面
│   ├── config_manager.py     # 配置管理器
│   ├── theme_toggle.py       # 主题切换组件
│   ├── settings_dialog.py    # 设置对话框
│   ├── toast_notification.py # 通知系统
│   ├── main_window.py        # 主窗口
│   ├── preview_dialog.py     # 预览对话框
│   └── crop_widget.py        # 裁剪组件
├── core/                      # 核心业务逻辑
│   ├── __init__.py
│   ├── converter.py          # 图片转换
│   ├── image_utils.py        # 图片工具
│   ├── mpkg_converter.py     # MPKG转换
│   └── ncm_converter.py      # NCM解密
└── .github/                   # GitHub配置
    └── workflows/
        └── build.yml         # CI/CD配置
```

## 🚀 快速开始

### 安装依赖
```bash
pip install -r requirements.txt
```

### 运行程序
```bash
python main.py
```

## 🎯 功能说明

### 1. 图片格式转换
- 支持多种格式：PNG、JPG、BMP、WebP、GIF、ICO、TIFF
- 批量转换：一次转换多个文件
- 尺寸调整：自定义宽度和高度，支持保持比例
- 质量压缩：可调节压缩质量（1-100%）
- 图片裁剪：可视化裁剪区域设置

### 2. MPKG视频提取
- 解析Wallpaper Engine的MPKG壁纸包
- 提取内部的MP4视频文件
- 批量提取支持

### 3. NCM音乐解密
- 解密网易云音乐NCM加密格式
- 支持输出为MP3或FLAC格式
- 批量解密支持

## 🎨 主题系统

### 切换主题
- 点击标题栏的主题切换按钮（☀️/🌙）
- 或在设置中切换主题

### 自定义主题
主题配置在 `ui/design_system.py` 中定义，支持：
- 亮色主题（默认）
- 暗黑主题

## ⚙️ 配置管理

配置文件保存在：
- Windows: `%APPDATA%\WallPaperConverter\config.json`
- 其他: `~/.wallpaper_converter/config.json`

### 可配置项
- 窗口大小和位置
- 默认输出格式
- 压缩质量
- 输出目录
- 主题设置
- 语言设置

## 🛠️ 开发指南

### 添加新组件
1. 在 `ui/widgets.py` 中创建新组件
2. 继承 `QWidget` 或相关基类
3. 使用 `design_system` 获取设计规范
4. 在 `ui/__init__.py` 中导出

### 添加新功能
1. 在 `core/` 中实现业务逻辑
2. 在 `ui/workers.py` 中创建后台线程
3. 在 `ui/main_window.py` 中添加UI

### 自定义主题
1. 在 `ui/design_system.py` 中定义新颜色
2. 更新 `generate_stylesheet()` 方法
3. 在组件中使用设计系统

## 📦 打包发布

### 使用PyInstaller
```bash
pyinstaller build.spec.template
```

### GitHub Actions
项目配置了自动构建，推送到GitHub后会自动构建Windows版本。

## 🐛 问题反馈

如有问题或建议，请在GitHub上提交Issue。

## 📄 许可证

MIT License

## 🙏 致谢

- PyQt5 - GUI框架
- Pillow - 图像处理
- ncmdump - NCM解密库

---

**享受使用！** 🎉
