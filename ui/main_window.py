"""
格式转换工具 - 主界面 (Windows 11 Fluent Design)
支持图片格式转换、MPKG 转 MP4、NCM 转音频
"""

import os
import sys
import ctypes
from pathlib import Path
from typing import List

from PyQt5.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QLabel, QPushButton, QFileDialog, QMessageBox, QFrame,
    QScrollArea, QSizePolicy, QRadioButton, QButtonGroup,
    QComboBox, QSlider, QSpinBox, QCheckBox, QProgressBar,
    QStackedWidget
)
from PyQt5.QtCore import (
    Qt, QPropertyAnimation, QEasingCurve, QTimer, QPoint, QSize
)
from PyQt5.QtGui import (
    QFont, QColor, QPalette, QLinearGradient, QPainter,
    QBrush, QPen, QFontMetrics, QIcon
)

sys.path.insert(0, str(Path(__file__).parent.parent))

from core.converter import (
    batch_convert, is_supported_file, OUTPUT_FORMATS, READABLE_EXTENSIONS
)
from core.image_utils import format_file_size, get_image_info
from core.mpkg_converter import (
    batch_mpkg_to_mp4, is_mpkg_file
)
from core.ncm_converter import (
    batch_ncm_to_audio, is_ncm_file, get_ncm_info
)
from ui.preview_dialog import PreviewDialog
from ui.design_system import design_system
from ui.config_manager import config_manager
from ui.widgets import (
    ModernButton, SettingsCard, FileListWidget,
    StatusLabel
)
from ui.workers import ConvertWorker, MPKGConvertWorker, NCMConvertWorker
from ui.theme_toggle import ThemeToggleButton
from ui.settings_dialog import SettingsDialog
from ui.toast_notification import toast_manager


class ACCENT_POLICY(ctypes.Structure):
    _fields_ = [
        ("AccentState", ctypes.c_int),
        ("AccentFlags", ctypes.c_int),
        ("GradientColor", ctypes.c_int),
        ("AnimationId", ctypes.c_int),
    ]


class WINDOWCOMPOSITIONATTRIBDATA(ctypes.Structure):
    _fields_ = [
        ("Attribute", ctypes.c_int),
        ("Data", ctypes.POINTER(ACCENT_POLICY)),
        ("SizeOfData", ctypes.c_int),
    ]


def set_acrylic_effect(hwnd, color=0x01F3F3F3):
    try:
        accent = ACCENT_POLICY()
        accent.AccentState = 3
        accent.GradientColor = color
        data = WINDOWCOMPOSITIONATTRIBDATA()
        data.Attribute = 19
        data.SizeOfData = ctypes.sizeof(accent)
        data.Data = ctypes.pointer(accent)
        ctypes.windll.user32.SetWindowCompositionAttribute(hwnd, ctypes.pointer(data))
    except Exception:
        pass


class NavItem(QPushButton):
    """左侧导航项"""

    def __init__(self, icon_text, title, parent=None):
        super().__init__(parent)
        self.icon_text = icon_text
        self.nav_title = title
        self.setCheckable(True)
        self.setCursor(Qt.PointingHandCursor)
        self.setFixedHeight(40)
        self.setMinimumWidth(180)

        self._setup_style()
        design_system.theme_changed.connect(lambda: self._setup_style())

    def _setup_style(self):
        c = design_system.colors
        if self.isChecked():
            self.setStyleSheet(f"""
                QPushButton {{
                    background: {c['primary_light']};
                    border: none;
                    border-left: 3px solid {c['primary']};
                    border-radius: 0 4px 4px 0;
                    text-align: left;
                    padding-left: 16px;
                    color: {c['primary']};
                    font-weight: 600;
                    font-size: 13px;
                }}
            """)
        else:
            self.setStyleSheet(f"""
                QPushButton {{
                    background: transparent;
                    border: none;
                    border-left: 3px solid transparent;
                    border-radius: 0 4px 4px 0;
                    text-align: left;
                    padding-left: 16px;
                    color: {c['text_primary']};
                    font-weight: 400;
                    font-size: 13px;
                }}
                QPushButton:hover {{
                    background: {c['overlay_hover']};
                }}
            """)

    def paintEvent(self, event):
        super().paintEvent(event)
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setRenderHint(QPainter.TextAntialiasing)

        c = design_system.colors
        icon_color = QColor(c['primary']) if self.isChecked() else QColor(c['text_secondary'])

        painter.setPen(icon_color)
        painter.setFont(QFont("Segoe UI", 11))
        painter.drawText(24, 0, 24, self.height(), Qt.AlignCenter, self.icon_text)

        text_color = QColor(c['primary']) if self.isChecked() else QColor(c['text_primary'])
        painter.setPen(text_color)
        weight = QFont.Bold if self.isChecked() else QFont.Normal
        painter.setFont(QFont("Microsoft YaHei", 12, weight))
        painter.drawText(56, 0, self.width() - 64, self.height(), Qt.AlignVCenter | Qt.AlignLeft, self.nav_title)

    def setChecked(self, checked):
        super().setChecked(checked)
        self._setup_style()


class MainWindow(QMainWindow):
    """主窗口"""

    def __init__(self):
        super().__init__()
        self.setWindowTitle("格式转换工具")
        self.setMinimumSize(960, 600)
        self.resize(1100, 700)

        self.setWindowFlags(
            Qt.FramelessWindowHint |
            Qt.WindowSystemMenuHint |
            Qt.WindowMinimizeButtonHint |
            Qt.WindowMaximizeButtonHint
        )
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.setMouseTracking(True)

        self.image_files: List[str] = []
        self.mpkg_files: List[str] = []
        self.ncm_files: List[str] = []
        self.worker = None
        self.crop_rects: dict = {}

        self._drag_pos = None
        self._resize_edge = None
        self._margin = 6

        self._fade_animation = None
        self._resize_timer = QTimer(self)
        self._resize_timer.setSingleShot(True)
        self._resize_timer.setInterval(16)

        self.init_ui()
        self.connect_signals()
        self.apply_shadow_effects()

        toast_manager.set_parent(self)
        QTimer.singleShot(10, self._apply_acrylic)
        self._setup_fade_in()
        self._load_config()
        design_system.theme_changed.connect(self._on_theme_changed)

    def _apply_acrylic(self):
        try:
            hwnd = int(self.winId())
            if design_system.current_theme == "dark":
                set_acrylic_effect(hwnd, 0x01202020)
            else:
                set_acrylic_effect(hwnd, 0x01F3F3F3)
        except Exception:
            pass

    def _setup_fade_in(self):
        self.setWindowOpacity(0.0)
        self._fade_animation = QPropertyAnimation(self, b"windowOpacity")
        self._fade_animation.setDuration(250)
        self._fade_animation.setStartValue(0.0)
        self._fade_animation.setEndValue(1.0)
        self._fade_animation.setEasingCurve(QEasingCurve.OutCubic)
        QTimer.singleShot(50, self._fade_animation.start)

    def init_ui(self):
        self.main_container = QWidget()
        self.main_container.setObjectName("mainContainer")
        self.main_container.setMouseTracking(True)
        self.setCentralWidget(self.main_container)

        root = QVBoxLayout(self.main_container)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        root.addWidget(self._create_title_bar())

        body = QWidget()
        body.setMouseTracking(True)
        body_layout = QHBoxLayout(body)
        body_layout.setContentsMargins(0, 0, 0, 0)
        body_layout.setSpacing(0)

        body_layout.addWidget(self._create_nav_panel())
        body_layout.addWidget(self._create_content_area())

        root.addWidget(body)

    def _create_title_bar(self):
        self.title_bar = QWidget()
        self.title_bar.setObjectName("titleBar")
        self.title_bar.setMouseTracking(True)
        self.title_bar.setFixedHeight(48)
        layout = QHBoxLayout(self.title_bar)
        layout.setContentsMargins(12, 0, 8, 0)
        layout.setSpacing(0)

        self.window_title_label = QLabel("格式转换工具")
        self.window_title_label.setObjectName("windowTitle")
        layout.addWidget(self.window_title_label)
        layout.addStretch()

        self.theme_btn = ThemeToggleButton()
        layout.addWidget(self.theme_btn)

        settings_btn = QPushButton("⚙")
        settings_btn.setObjectName("sysBtn")
        settings_btn.setToolTip("设置")
        settings_btn.clicked.connect(self._show_settings)
        layout.addWidget(settings_btn)

        self.min_btn = QPushButton("–")
        self.min_btn.setObjectName("sysBtn")
        self.min_btn.clicked.connect(self.showMinimized)
        layout.addWidget(self.min_btn)

        self.max_btn = QPushButton("□")
        self.max_btn.setObjectName("sysBtn")
        self.max_btn.clicked.connect(self._toggle_maximize)
        layout.addWidget(self.max_btn)

        self.close_btn = QPushButton("✕")
        self.close_btn.setObjectName("closeBtn")
        self.close_btn.clicked.connect(self.close)
        layout.addWidget(self.close_btn)

        return self.title_bar

    def _create_nav_panel(self):
        nav = QFrame()
        nav.setObjectName("navPanel")
        nav.setFixedWidth(220)
        nav_layout = QVBoxLayout(nav)
        nav_layout.setContentsMargins(8, 16, 8, 16)
        nav_layout.setSpacing(4)

        self.nav_group = QButtonGroup(self)
        self.nav_group.setExclusive(True)

        nav_items = [
            ("\U0001F5BC", "图片转换", 0),
            ("\U0001F3AC", "MPKG 提取", 1),
            ("\U0001F3B5", "NCM 解密", 2),
        ]

        self.nav_buttons = []
        for icon, title, idx in nav_items:
            item = NavItem(icon, title)
            item.setChecked(idx == 0)
            self.nav_group.addButton(item, idx)
            nav_layout.addWidget(item)
            self.nav_buttons.append(item)

        nav_layout.addStretch()

        version_label = QLabel("v1.2.0")
        version_label.setStyleSheet(f"""
            color: {design_system.get_color('text_tertiary')};
            font-size: 11px;
            padding: 8px 16px;
        """)
        nav_layout.addWidget(version_label)

        return nav

    def _create_content_area(self):
        content = QStackedWidget()
        content.setObjectName("contentPanel")

        content.addWidget(self._create_image_page())
        content.addWidget(self._create_mpkg_page())
        content.addWidget(self._create_ncm_page())

        self.content_stack = content
        return content

    def _create_image_page(self):
        page = QWidget()
        layout = QHBoxLayout(page)
        layout.setContentsMargins(20, 16, 20, 16)
        layout.setSpacing(16)

        left = self._create_file_list_panel("图片")
        layout.addWidget(left, 5)

        right = self._create_image_settings_panel()
        layout.addWidget(right, 4)

        return page

    def _create_mpkg_page(self):
        page = QWidget()
        layout = QHBoxLayout(page)
        layout.setContentsMargins(20, 16, 20, 16)
        layout.setSpacing(16)

        left = self._create_file_list_panel("MPKG")
        layout.addWidget(left, 5)

        right = self._create_mpkg_settings_panel()
        layout.addWidget(right, 4)

        return page

    def _create_ncm_page(self):
        page = QWidget()
        layout = QHBoxLayout(page)
        layout.setContentsMargins(20, 16, 20, 16)
        layout.setSpacing(16)

        left = self._create_file_list_panel("NCM")
        layout.addWidget(left, 5)

        right = self._create_ncm_settings_panel()
        layout.addWidget(right, 4)

        return page

    def _create_file_list_panel(self, mode_label):
        panel = QWidget()
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(12)

        self.title_label = QLabel(f"待转换{mode_label}文件")
        self.title_label.setObjectName("titleLabel")
        layout.addWidget(self.title_label)

        self.subtitle_label = QLabel("拖拽文件或文件夹到下方，或点击按钮添加")
        self.subtitle_label.setObjectName("subtitleLabel")
        layout.addWidget(self.subtitle_label)

        btn_row = QHBoxLayout()
        btn_row.setSpacing(8)

        self.add_btn = ModernButton("添加文件")
        self.add_btn.clicked.connect(self.add_files)
        btn_row.addWidget(self.add_btn)

        self.add_folder_btn = ModernButton("添加文件夹")
        self.add_folder_btn.clicked.connect(self.add_folder)
        btn_row.addWidget(self.add_folder_btn)

        btn_row.addStretch()

        clear_btn = ModernButton("清空", variant="danger")
        clear_btn.clicked.connect(self.clear_files)
        btn_row.addWidget(clear_btn)

        layout.addLayout(btn_row)

        self.file_list = FileListWidget(mode='image')
        self.file_list.files_dropped.connect(self.add_files_to_list)
        self.file_list.itemDoubleClicked.connect(self.preview_file)
        layout.addWidget(self.file_list, 1)

        bottom = QHBoxLayout()

        self.file_count_label = QLabel("共 0 个文件")
        self.file_count_label.setObjectName("countLabel")
        bottom.addWidget(self.file_count_label)

        bottom.addStretch()

        self.preview_btn = ModernButton("预览/裁剪")
        self.preview_btn.clicked.connect(self.preview_selected_file)
        bottom.addWidget(self.preview_btn)

        hint = QLabel("双击预览 | Delete 删除")
        hint.setObjectName("subtitleLabel")
        bottom.addWidget(hint)

        layout.addLayout(bottom)

        return panel

    def _create_image_settings_panel(self):
        panel = QWidget()
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(12)

        header = QLabel("转换设置")
        header.setObjectName("titleLabel")
        layout.addWidget(header)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.NoFrame)
        scroll_content = QWidget()
        scroll_content.setStyleSheet(f"background: {design_system.get_color('background')};")
        scroll_layout = QVBoxLayout(scroll_content)
        scroll_layout.setContentsMargins(0, 0, 4, 0)
        scroll_layout.setSpacing(12)

        fmt_card = SettingsCard("输出格式")
        fmt_row = QHBoxLayout()
        fmt_row.setSpacing(12)
        fmt_label = QLabel("格式")
        fmt_label.setMinimumWidth(50)
        fmt_row.addWidget(fmt_label)
        self.format_combo = QComboBox()
        self.format_combo.addItems(OUTPUT_FORMATS)
        self.format_combo.setCurrentText("png")
        fmt_row.addWidget(self.format_combo, 1)
        fmt_row.addStretch()
        fmt_card.addLayout(fmt_row)
        scroll_layout.addWidget(fmt_card)

        size_card = SettingsCard("尺寸调整")
        self.resize_check = QCheckBox("启用尺寸调整")
        size_card.main_layout.insertWidget(1, self.resize_check)

        size_row = QHBoxLayout()
        size_row.setSpacing(12)
        w_label = QLabel("宽")
        w_label.setMinimumWidth(30)
        size_row.addWidget(w_label)
        self.width_spin = QSpinBox()
        self.width_spin.setRange(1, 10000)
        self.width_spin.setValue(800)
        self.width_spin.setSuffix(" px")
        size_row.addWidget(self.width_spin)
        h_label = QLabel("高")
        h_label.setMinimumWidth(30)
        size_row.addWidget(h_label)
        self.height_spin = QSpinBox()
        self.height_spin.setRange(1, 10000)
        self.height_spin.setValue(600)
        self.height_spin.setSuffix(" px")
        size_row.addWidget(self.height_spin)
        self.keep_ratio_check = QCheckBox("保持比例")
        self.keep_ratio_check.setChecked(True)
        size_row.addWidget(self.keep_ratio_check)
        size_row.addStretch()
        size_card.addLayout(size_row)
        scroll_layout.addWidget(size_card)

        def toggle_size(checked):
            en = checked == Qt.Checked
            self.width_spin.setEnabled(en)
            self.height_spin.setEnabled(en)
            self.keep_ratio_check.setEnabled(en)

        self.resize_check.stateChanged.connect(toggle_size)
        toggle_size(Qt.Unchecked)

        crop_card = SettingsCard("图片裁剪")
        self.crop_check = QCheckBox("启用裁剪")
        crop_card.main_layout.insertWidget(1, self.crop_check)
        crop_hint = QLabel("双击文件预览并设置裁剪区域")
        crop_hint.setObjectName("subtitleLabel")
        crop_card.addWidget(crop_hint)
        self.crop_info_label = QLabel("未设置裁剪区域")
        self.crop_info_label.setStyleSheet(f"""
            background: {design_system.get_color('surface_tertiary')};
            border-radius: 4px;
            padding: 8px;
            color: {design_system.get_color('text_tertiary')};
        """)
        crop_card.addWidget(self.crop_info_label)
        scroll_layout.addWidget(crop_card)

        def toggle_crop(checked):
            en = checked == Qt.Checked
            crop_hint.setEnabled(en)
            self.crop_info_label.setEnabled(en)

        self.crop_check.stateChanged.connect(toggle_crop)
        toggle_crop(Qt.Unchecked)

        quality_card = SettingsCard("压缩质量")
        q_row = QHBoxLayout()
        q_row.setSpacing(12)
        q_label = QLabel("质量")
        q_label.setMinimumWidth(50)
        q_row.addWidget(q_label)
        self.quality_slider = QSlider(Qt.Horizontal)
        self.quality_slider.setRange(1, 100)
        self.quality_slider.setValue(85)
        q_row.addWidget(self.quality_slider, 1)
        self.quality_label = QLabel("85%")
        self.quality_label.setStyleSheet(f"""
            font-weight: 600;
            color: {design_system.get_color('primary')};
            min-width: 40px;
        """)
        q_row.addWidget(self.quality_label)
        quality_card.addLayout(q_row)
        q_hint = QLabel("仅对 JPG/WebP 格式有效")
        q_hint.setObjectName("subtitleLabel")
        quality_card.addWidget(q_hint)
        scroll_layout.addWidget(quality_card)

        out_card = SettingsCard("输出目录")
        out_row = QHBoxLayout()
        out_row.setSpacing(12)
        out_label = QLabel("目录")
        out_label.setMinimumWidth(50)
        out_row.addWidget(out_label)
        self.output_path_label = QLabel("未选择")
        self.output_path_label.setStyleSheet(f"""
            background: {design_system.get_color('surface_tertiary')};
            border-radius: 4px;
            padding: 8px;
            color: {design_system.get_color('text_tertiary')};
        """)
        out_row.addWidget(self.output_path_label, 1)
        browse_btn = ModernButton("浏览")
        browse_btn.clicked.connect(self.browse_output_dir)
        out_row.addWidget(browse_btn)
        out_card.addLayout(out_row)
        scroll_layout.addWidget(out_card)

        self.progress_bar = QProgressBar()
        self.progress_bar.setVisible(False)
        self.progress_bar.setFixedHeight(4)
        scroll_layout.addWidget(self.progress_bar)

        self.status_label = StatusLabel()
        scroll_layout.addWidget(self.status_label)

        scroll_layout.addStretch()
        scroll.setWidget(scroll_content)
        layout.addWidget(scroll, 1)

        self.image_convert_btn = ModernButton("开始转换", variant="primary")
        self.image_convert_btn.clicked.connect(self.start_image_convert)
        self.image_convert_btn.setFixedHeight(40)
        layout.addWidget(self.image_convert_btn)

        return panel

    def _create_mpkg_settings_panel(self):
        panel = QWidget()
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(12)

        header = QLabel("MPKG 提取设置")
        header.setObjectName("titleLabel")
        layout.addWidget(header)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.NoFrame)
        scroll_content = QWidget()
        scroll_content.setStyleSheet(f"background: {design_system.get_color('background')};")
        scroll_layout = QVBoxLayout(scroll_content)
        scroll_layout.setContentsMargins(0, 0, 4, 0)
        scroll_layout.setSpacing(12)

        info_card = SettingsCard("关于 MPKG 格式")
        info_text = QLabel(
            "MPKG 是 Wallpaper Engine 的壁纸包格式，\n"
            "内部包含视频文件。此工具可以提取其中的 MP4 视频。"
        )
        info_text.setWordWrap(True)
        info_text.setObjectName("subtitleLabel")
        info_card.addWidget(info_text)
        scroll_layout.addWidget(info_card)

        out_card = SettingsCard("输出目录")
        out_row = QHBoxLayout()
        out_row.setSpacing(12)
        out_label = QLabel("目录")
        out_label.setMinimumWidth(50)
        out_row.addWidget(out_label)
        self.mpkg_output_path_label = QLabel("未选择")
        self.mpkg_output_path_label.setStyleSheet(f"""
            background: {design_system.get_color('surface_tertiary')};
            border-radius: 4px;
            padding: 8px;
            color: {design_system.get_color('text_tertiary')};
        """)
        out_row.addWidget(self.mpkg_output_path_label, 1)
        browse_btn = ModernButton("浏览")
        browse_btn.clicked.connect(self.browse_mpkg_output_dir)
        out_row.addWidget(browse_btn)
        out_card.addLayout(out_row)
        scroll_layout.addWidget(out_card)

        self.mpkg_progress_bar = QProgressBar()
        self.mpkg_progress_bar.setVisible(False)
        self.mpkg_progress_bar.setFixedHeight(4)
        scroll_layout.addWidget(self.mpkg_progress_bar)

        self.mpkg_status_label = StatusLabel()
        scroll_layout.addWidget(self.mpkg_status_label)

        scroll_layout.addStretch()
        scroll.setWidget(scroll_content)
        layout.addWidget(scroll, 1)

        self.mpkg_convert_btn = ModernButton("开始提取", variant="primary")
        self.mpkg_convert_btn.clicked.connect(self.start_mpkg_convert)
        self.mpkg_convert_btn.setFixedHeight(40)
        layout.addWidget(self.mpkg_convert_btn)

        return panel

    def _create_ncm_settings_panel(self):
        panel = QWidget()
        layout = QVBoxLayout(panel)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(12)

        header = QLabel("NCM 解密设置")
        header.setObjectName("titleLabel")
        layout.addWidget(header)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.NoFrame)
        scroll_content = QWidget()
        scroll_content.setStyleSheet(f"background: {design_system.get_color('background')};")
        scroll_layout = QVBoxLayout(scroll_content)
        scroll_layout.setContentsMargins(0, 0, 4, 0)
        scroll_layout.setSpacing(12)

        info_card = SettingsCard("关于 NCM 格式")
        info_text = QLabel(
            "NCM 是网易云音乐加密格式，\n"
            "此工具可以将 NCM 解密并转换为 MP3/FLAC 格式。"
        )
        info_text.setWordWrap(True)
        info_text.setObjectName("subtitleLabel")
        info_card.addWidget(info_text)
        scroll_layout.addWidget(info_card)

        fmt_card = SettingsCard("输出格式")
        fmt_row = QHBoxLayout()
        fmt_row.setSpacing(12)
        fmt_label = QLabel("格式")
        fmt_label.setMinimumWidth(50)
        fmt_row.addWidget(fmt_label)
        self.ncm_format_combo = QComboBox()
        self.ncm_format_combo.addItems(['mp3', 'flac'])
        fmt_row.addWidget(self.ncm_format_combo, 1)
        fmt_row.addStretch()
        fmt_card.addLayout(fmt_row)
        scroll_layout.addWidget(fmt_card)

        out_card = SettingsCard("输出目录")
        out_row = QHBoxLayout()
        out_row.setSpacing(12)
        out_label = QLabel("目录")
        out_label.setMinimumWidth(50)
        out_row.addWidget(out_label)
        self.ncm_output_path_label = QLabel("未选择")
        self.ncm_output_path_label.setStyleSheet(f"""
            background: {design_system.get_color('surface_tertiary')};
            border-radius: 4px;
            padding: 8px;
            color: {design_system.get_color('text_tertiary')};
        """)
        out_row.addWidget(self.ncm_output_path_label, 1)
        browse_btn = ModernButton("浏览")
        browse_btn.clicked.connect(self.browse_ncm_output_dir)
        out_row.addWidget(browse_btn)
        out_card.addLayout(out_row)
        scroll_layout.addWidget(out_card)

        self.ncm_progress_bar = QProgressBar()
        self.ncm_progress_bar.setVisible(False)
        self.ncm_progress_bar.setFixedHeight(4)
        scroll_layout.addWidget(self.ncm_progress_bar)

        self.ncm_status_label = StatusLabel()
        scroll_layout.addWidget(self.ncm_status_label)

        scroll_layout.addStretch()
        scroll.setWidget(scroll_content)
        layout.addWidget(scroll, 1)

        self.ncm_convert_btn = ModernButton("开始转换", variant="primary")
        self.ncm_convert_btn.clicked.connect(self.start_ncm_convert)
        self.ncm_convert_btn.setFixedHeight(40)
        layout.addWidget(self.ncm_convert_btn)

        return panel

    def apply_shadow_effects(self):
        from PyQt5.QtWidgets import QGraphicsDropShadowEffect
        shadow = QGraphicsDropShadowEffect(self)
        shadow.setBlurRadius(16)
        shadow.setColor(QColor(0, 0, 0, 30))
        shadow.setOffset(0, 2)
        self.main_container.setGraphicsEffect(shadow)

    def connect_signals(self):
        self.quality_slider.valueChanged.connect(
            lambda v: self.quality_label.setText(f"{v}%")
        )
        self.nav_group.buttonClicked.connect(self.on_nav_changed)

    def on_nav_changed(self, button):
        idx = self.nav_group.id(button)
        self.content_stack.setCurrentIndex(idx)
        mode_map = {0: ('image', '图片', '图片文件或文件夹'),
                    1: ('mpkg', 'MPKG', 'MPKG 文件或文件夹'),
                    2: ('ncm', 'NCM', 'NCM 文件或文件夹')}
        mode, label, hint = mode_map[idx]
        self.file_list.set_mode(mode)
        self.title_label.setText(f"待转换{label}文件")
        self.subtitle_label.setText(f"拖拽{hint}到下方，或点击按钮添加")
        self.preview_btn.setVisible(idx == 0)
        self.refresh_file_list_for_mode()

    def _toggle_maximize(self):
        if self.isMaximized():
            self.showNormal()
            self.max_btn.setText("□")
        else:
            self.showMaximized()
            self.max_btn.setText("❐")

    def _get_resize_edge(self, pos):
        w, h = self.width(), self.height()
        x, y = pos.x(), pos.y()
        edge = 0
        if x < self._margin:
            edge |= int(Qt.LeftEdge)
        if x > w - self._margin:
            edge |= int(Qt.RightEdge)
        if y < self._margin:
            edge |= int(Qt.TopEdge)
        if y > h - self._margin:
            edge |= int(Qt.BottomEdge)
        return edge

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            edge = self._get_resize_edge(event.pos())
            if edge:
                self.windowHandle().startSystemResize(Qt.Edges(edge))
            elif self.title_bar.underMouse():
                self.windowHandle().startSystemMove()
            event.accept()

    def mouseMoveEvent(self, event):
        if not self._resize_timer.isActive():
            edge = self._get_resize_edge(event.pos())
            self._update_cursor_for_edge(edge)
        super().mouseMoveEvent(event)

    def _update_cursor_for_edge(self, edge):
        lt = int(Qt.LeftEdge) | int(Qt.TopEdge)
        rb = int(Qt.RightEdge) | int(Qt.BottomEdge)
        rt = int(Qt.RightEdge) | int(Qt.TopEdge)
        lb = int(Qt.LeftEdge) | int(Qt.BottomEdge)
        h = int(Qt.LeftEdge) | int(Qt.RightEdge)
        v = int(Qt.TopEdge) | int(Qt.BottomEdge)
        if edge == lt or edge == rb:
            self.setCursor(Qt.SizeFDiagCursor)
        elif edge == rt or edge == lb:
            self.setCursor(Qt.SizeBDiagCursor)
        elif edge & h:
            self.setCursor(Qt.SizeHorCursor)
        elif edge & v:
            self.setCursor(Qt.SizeVerCursor)
        else:
            self.setCursor(Qt.ArrowCursor)

    def refresh_file_list_for_mode(self):
        self.file_list.clear()
        if self.nav_group.checkedId() == 0:
            files = self.image_files
            for fp in files:
                info = get_image_info(fp)
                if info:
                    txt = f"{os.path.basename(fp)}  •  {info['width']}×{info['height']}  •  {format_file_size(info['size'])}"
                else:
                    txt = os.path.basename(fp)
                self.file_list.addItem(txt)
        elif self.nav_group.checkedId() == 1:
            files = self.mpkg_files
            for fp in files:
                sz = os.path.getsize(fp)
                self.file_list.addItem(f"{os.path.basename(fp)}  •  {format_file_size(sz)}")
        else:
            files = self.ncm_files
            for fp in files:
                info = get_ncm_info(fp)
                if info:
                    self.file_list.addItem(f"{os.path.basename(fp)}  •  {format_file_size(info['size'])}")
                else:
                    self.file_list.addItem(os.path.basename(fp))
        self.update_file_count()

    def add_files(self):
        idx = self.nav_group.checkedId()
        if idx == 0:
            flt = "图片文件 (*" + " *".join(READABLE_EXTENSIONS) + ")"
            files, _ = QFileDialog.getOpenFileNames(self, "选择图片文件", "", flt)
        elif idx == 1:
            files, _ = QFileDialog.getOpenFileNames(self, "选择 MPKG 文件", "", "MPKG 文件 (*.mpkg)")
        else:
            files, _ = QFileDialog.getOpenFileNames(self, "选择 NCM 文件", "", "NCM 文件 (*.ncm)")
        if files:
            self.add_files_to_list(files)

    def add_folder(self):
        folder = QFileDialog.getExistingDirectory(self, "选择文件夹")
        if folder:
            files = []
            idx = self.nav_group.checkedId()
            for root, _, fns in os.walk(folder):
                for fn in fns:
                    fp = os.path.join(root, fn)
                    if idx == 0 and is_supported_file(fp):
                        files.append(fp)
                    elif idx == 1 and is_mpkg_file(fp):
                        files.append(fp)
                    elif idx == 2 and is_ncm_file(fp):
                        files.append(fp)
            if files:
                self.add_files_to_list(files)

    def add_files_to_list(self, files: List[str]):
        idx = self.nav_group.checkedId()
        if idx == 0:
            target = self.image_files
        elif idx == 1:
            target = self.mpkg_files
        else:
            target = self.ncm_files

        new_count = 0
        for fp in files:
            if fp not in target:
                target.append(fp)
                if idx == 0:
                    info = get_image_info(fp)
                    if info:
                        txt = f"{os.path.basename(fp)}  •  {info['width']}×{info['height']}  •  {format_file_size(info['size'])}"
                    else:
                        txt = os.path.basename(fp)
                elif idx == 1:
                    sz = os.path.getsize(fp)
                    txt = f"{os.path.basename(fp)}  •  {format_file_size(sz)}"
                else:
                    info = get_ncm_info(fp)
                    if info:
                        txt = f"{os.path.basename(fp)}  •  {format_file_size(info['size'])}"
                    else:
                        txt = os.path.basename(fp)
                self.file_list.addItem(txt)
                new_count += 1

        if new_count > 0:
            toast_manager.show_success(f"已添加 {new_count} 个文件")
        self.update_file_count()

    def clear_files(self):
        idx = self.nav_group.checkedId()
        if idx == 0:
            self.image_files.clear()
            self.crop_rects.clear()
            self.update_crop_info()
        elif idx == 1:
            self.mpkg_files.clear()
        else:
            self.ncm_files.clear()
        self.file_list.clear()
        self.update_file_count()
        toast_manager.show_info("已清空文件列表")

    def preview_file(self, item):
        if self.nav_group.checkedId() != 0:
            return
        row = self.file_list.row(item)
        if 0 <= row < len(self.image_files):
            self._show_preview_dialog(self.image_files[row])

    def preview_selected_file(self):
        if self.nav_group.checkedId() != 0:
            return
        sel = self.file_list.currentRow()
        if 0 <= sel < len(self.image_files):
            self._show_preview_dialog(self.image_files[sel])
        else:
            QMessageBox.information(self, "提示", "请先选择一个文件")

    def _show_preview_dialog(self, filepath: str):
        try:
            dialog = PreviewDialog(filepath, self)
            if filepath in self.crop_rects:
                dialog.crop_widget.set_crop_rect(self.crop_rects[filepath])
            if dialog.exec_() == PreviewDialog.Accepted:
                crop_rect = dialog.get_crop_rect()
                if crop_rect and crop_rect.isValid():
                    self.crop_rects[filepath] = crop_rect
                    self.crop_check.setChecked(True)
                    self.update_crop_info()
        except ValueError as e:
            QMessageBox.warning(self, "错误", str(e))

    def update_crop_info(self):
        if self.crop_rects:
            count = len(self.crop_rects)
            self.crop_info_label.setText(f"已设置 {count} 个文件的裁剪区域")
            self.crop_info_label.setStyleSheet(f"""
                background: {design_system.get_color('success_light')};
                border-radius: 4px;
                padding: 8px;
                color: {design_system.get_color('success')};
            """)
        else:
            self.crop_info_label.setText("未设置裁剪区域")
            self.crop_info_label.setStyleSheet(f"""
                background: {design_system.get_color('surface_tertiary')};
                border-radius: 4px;
                padding: 8px;
                color: {design_system.get_color('text_tertiary')};
            """)

    def update_file_count(self):
        idx = self.nav_group.checkedId()
        if idx == 0:
            count = len(self.image_files)
        elif idx == 1:
            count = len(self.mpkg_files)
        else:
            count = len(self.ncm_files)
        self.file_count_label.setText(f"共 {count} 个文件")

    def _style_output_label(self, label, text):
        label.setText(text)
        label.setStyleSheet(f"""
            background: {design_system.get_color('success_light')};
            border-radius: 4px;
            padding: 8px;
            color: {design_system.get_color('success')};
        """)

    def browse_output_dir(self):
        folder = QFileDialog.getExistingDirectory(self, "选择输出目录")
        if folder:
            self._style_output_label(self.output_path_label, folder)

    def browse_mpkg_output_dir(self):
        folder = QFileDialog.getExistingDirectory(self, "选择输出目录")
        if folder:
            self._style_output_label(self.mpkg_output_path_label, folder)

    def browse_ncm_output_dir(self):
        folder = QFileDialog.getExistingDirectory(self, "选择输出目录")
        if folder:
            self._style_output_label(self.ncm_output_path_label, folder)

    def start_image_convert(self):
        if not self.image_files:
            QMessageBox.warning(self, "提示", "请先添加要转换的图片文件")
            return
        output_dir = self.output_path_label.text()
        if output_dir == "未选择":
            QMessageBox.warning(self, "提示", "请选择输出目录")
            return

        crop_rects = {}
        if self.crop_check.isChecked() and self.crop_rects:
            for fp, rect in self.crop_rects.items():
                crop_rects[fp] = (rect.left(), rect.top(), rect.right(), rect.bottom())

        self.image_convert_btn.setEnabled(False)
        self.image_convert_btn.setText("转换中...")
        self.progress_bar.setVisible(True)
        self.progress_bar.setValue(0)
        self.progress_bar.setMaximum(len(self.image_files))
        self.status_label.set_status("default", "正在准备转换...")

        self.worker = ConvertWorker(
            self.image_files, output_dir, self.format_combo.currentText(),
            self.quality_slider.value(),
            (self.width_spin.value(), self.height_spin.value()) if self.resize_check.isChecked() else None,
            self.keep_ratio_check.isChecked(), crop_rects
        )
        self.worker.progress.connect(self._on_progress)
        self.worker.finished.connect(self.on_image_finished)
        self.worker.start()

    def _on_progress(self, current, total, message, bar=None, status=None):
        if bar is None:
            bar = self.progress_bar
        if status is None:
            status = self.status_label
        if hasattr(self, '_prog_anim'):
            self._prog_anim.stop()
        self._prog_anim = QPropertyAnimation(bar, b"value")
        self._prog_anim.setDuration(150)
        self._prog_anim.setStartValue(bar.value())
        self._prog_anim.setEndValue(current)
        self._prog_anim.setEasingCurve(QEasingCurve.OutCubic)
        self._prog_anim.start()
        pct = int(current / total * 100) if total > 0 else 0
        status.set_status("default", f"正在处理 {current}/{total} ({pct}%)")

    def on_image_finished(self, success, fail, errors):
        self.image_convert_btn.setEnabled(True)
        self.image_convert_btn.setText("开始转换")
        self.progress_bar.setVisible(False)
        if fail == 0:
            self.status_label.set_status("success", f"转换完成！成功处理 {success} 个文件")
            toast_manager.show_success(f"成功转换 {success} 个文件！")
            if config_manager.get('general.show_notifications', True):
                QMessageBox.information(self, "完成", f"成功转换 {success} 个文件！")
        else:
            self.status_label.set_status("warning", f"完成：成功 {success}，失败 {fail}")
            toast_manager.show_warning(f"转换完成，{fail} 个文件失败")
            err = f"成功: {success}, 失败: {fail}\n\n失败原因:\n" + "\n".join(errors[:10])
            if len(errors) > 10:
                err += f"\n... 还有 {len(errors) - 10} 个错误"
            QMessageBox.warning(self, "完成", err)

    def start_mpkg_convert(self):
        if not self.mpkg_files:
            QMessageBox.warning(self, "提示", "请先添加要转换的 MPKG 文件")
            return
        output_dir = self.mpkg_output_path_label.text()
        if output_dir == "未选择":
            QMessageBox.warning(self, "提示", "请选择输出目录")
            return
        self.mpkg_convert_btn.setEnabled(False)
        self.mpkg_convert_btn.setText("提取中...")
        self.mpkg_progress_bar.setVisible(True)
        self.mpkg_progress_bar.setValue(0)
        self.mpkg_progress_bar.setMaximum(len(self.mpkg_files))
        self.mpkg_status_label.set_status("default", "正在准备提取...")
        self.worker = MPKGConvertWorker(self.mpkg_files, output_dir)
        self.worker.progress.connect(lambda c, t, m: self._on_progress(c, t, m, self.mpkg_progress_bar, self.mpkg_status_label))
        self.worker.finished.connect(self.on_mpkg_finished)
        self.worker.start()

    def on_mpkg_finished(self, success, fail, errors):
        self.mpkg_convert_btn.setEnabled(True)
        self.mpkg_convert_btn.setText("开始提取")
        self.mpkg_progress_bar.setVisible(False)
        if fail == 0:
            self.mpkg_status_label.set_status("success", f"提取完成！成功处理 {success} 个文件")
            toast_manager.show_success(f"成功提取 {success} 个 MP4 文件！")
            if config_manager.get('general.show_notifications', True):
                QMessageBox.information(self, "完成", f"成功提取 {success} 个 MP4 文件！")
        else:
            self.mpkg_status_label.set_status("warning", f"完成：成功 {success}，失败 {fail}")
            toast_manager.show_warning(f"提取完成，{fail} 个文件失败")
            err = f"成功: {success}, 失败: {fail}\n\n失败原因:\n" + "\n".join(errors[:10])
            if len(errors) > 10:
                err += f"\n... 还有 {len(errors) - 10} 个错误"
            QMessageBox.warning(self, "完成", err)

    def start_ncm_convert(self):
        if not self.ncm_files:
            QMessageBox.warning(self, "提示", "请先添加要转换的 NCM 文件")
            return
        output_dir = self.ncm_output_path_label.text()
        if output_dir == "未选择":
            QMessageBox.warning(self, "提示", "请选择输出目录")
            return
        self.ncm_convert_btn.setEnabled(False)
        self.ncm_convert_btn.setText("转换中...")
        self.ncm_progress_bar.setVisible(True)
        self.ncm_progress_bar.setValue(0)
        self.ncm_progress_bar.setMaximum(len(self.ncm_files))
        self.ncm_status_label.set_status("default", "正在准备转换...")
        self.worker = NCMConvertWorker(self.ncm_files, output_dir, self.ncm_format_combo.currentText())
        self.worker.progress.connect(lambda c, t, m: self._on_progress(c, t, m, self.ncm_progress_bar, self.ncm_status_label))
        self.worker.finished.connect(self.on_ncm_finished)
        self.worker.start()

    def on_ncm_finished(self, success, fail, errors):
        self.ncm_convert_btn.setEnabled(True)
        self.ncm_convert_btn.setText("开始转换")
        self.ncm_progress_bar.setVisible(False)
        if fail == 0:
            self.ncm_status_label.set_status("success", f"转换完成！成功处理 {success} 个文件")
            toast_manager.show_success(f"成功转换 {success} 个音频文件！")
            if config_manager.get('general.show_notifications', True):
                QMessageBox.information(self, "完成", f"成功转换 {success} 个音频文件！")
        else:
            self.ncm_status_label.set_status("warning", f"完成：成功 {success}，失败 {fail}")
            toast_manager.show_warning(f"转换完成，{fail} 个文件失败")
            err = f"成功: {success}, 失败: {fail}\n\n失败原因:\n" + "\n".join(errors[:10])
            if len(errors) > 10:
                err += f"\n... 还有 {len(errors) - 10} 个错误"
            QMessageBox.warning(self, "完成", err)

    def _show_settings(self):
        dialog = SettingsDialog(self)
        dialog.exec_()

    def _load_config(self):
        wc = config_manager.get_window_config()
        if wc.get('maximized', False):
            self.showMaximized()
            self.max_btn.setText("❐")

        theme = wc.get('theme', 'light')
        design_system.set_theme(theme)

        ic = config_manager.get_image_config()
        self.format_combo.setCurrentText(ic.get('output_format', 'png'))
        self.quality_slider.setValue(ic.get('quality', 85))
        self.width_spin.setValue(ic.get('width', 800))
        self.height_spin.setValue(ic.get('height', 600))
        self.keep_ratio_check.setChecked(ic.get('keep_ratio', True))
        od = ic.get('output_dir', '')
        if od:
            self._style_output_label(self.output_path_label, od)

        mc = config_manager.get_mpkg_config()
        mo = mc.get('output_dir', '')
        if mo:
            self._style_output_label(self.mpkg_output_path_label, mo)

        nc = config_manager.get_ncm_config()
        self.ncm_format_combo.setCurrentText(nc.get('output_format', 'mp3'))
        no = nc.get('output_dir', '')
        if no:
            self._style_output_label(self.ncm_output_path_label, no)

    def _save_config(self):
        config_manager.set_window_config(
            width=self.width(), height=self.height(),
            maximized=self.isMaximized(), theme=design_system.current_theme
        )
        config_manager.set_image_config(
            output_format=self.format_combo.currentText(),
            quality=self.quality_slider.value(),
            width=self.width_spin.value(), height=self.height_spin.value(),
            keep_ratio=self.keep_ratio_check.isChecked(),
            output_dir=self.output_path_label.text() if self.output_path_label.text() != "未选择" else ""
        )
        config_manager.set_mpkg_config(
            output_dir=self.mpkg_output_path_label.text() if self.mpkg_output_path_label.text() != "未选择" else ""
        )
        config_manager.set_ncm_config(
            output_format=self.ncm_format_combo.currentText(),
            output_dir=self.ncm_output_path_label.text() if self.ncm_output_path_label.text() != "未选择" else ""
        )
        config_manager.save()

    def _on_theme_changed(self, theme):
        for btn in self.nav_buttons:
            btn._setup_style()
        self._apply_acrylic()

    def closeEvent(self, event):
        self._save_config()
        super().closeEvent(event)
