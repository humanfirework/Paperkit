"""
设置对话框模块 - Windows 11 风格
"""

from PyQt5.QtWidgets import (
    QDialog, QVBoxLayout, QHBoxLayout, QLabel, QPushButton,
    QTabWidget, QWidget, QGroupBox, QCheckBox, QComboBox,
    QSpinBox, QLineEdit, QFileDialog, QMessageBox, QFrame
)
from PyQt5.QtCore import Qt, QPropertyAnimation, QEasingCurve

from ui.design_system import design_system
from ui.config_manager import config_manager
from ui.widgets import ModernButton


class SettingsDialog(QDialog):
    """设置对话框"""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setWindowTitle("设置")
        self.setMinimumSize(480, 380)
        self.resize(560, 460)

        self.setWindowFlags(self.windowFlags() & ~Qt.WindowContextHelpButtonHint)

        self._setup_ui()
        self._load_settings()
        design_system.theme_changed.connect(self._update_styles)

    def _setup_ui(self):
        self.setStyleSheet(f"""
            QDialog {{
                background: {design_system.get_color('mica')};
            }}
        """)

        layout = QVBoxLayout(self)
        layout.setSpacing(16)
        layout.setContentsMargins(24, 20, 24, 20)

        title_label = QLabel("设置")
        title_label.setStyleSheet(f"""
            font-size: {design_system.get_font_size('2xl')};
            font-weight: 600;
            color: {design_system.get_color('text_primary')};
        """)
        layout.addWidget(title_label)

        self.tab_widget = QTabWidget()
        self._apply_tab_style()

        self.tab_widget.addTab(self._create_general_tab(), "通用")
        self.tab_widget.addTab(self._create_image_tab(), "图片转换")
        self.tab_widget.addTab(self._create_appearance_tab(), "外观")

        layout.addWidget(self.tab_widget, 1)

        btn_layout = QHBoxLayout()
        btn_layout.setSpacing(8)

        reset_btn = ModernButton("重置默认", variant="danger")
        reset_btn.clicked.connect(self._reset_settings)
        btn_layout.addWidget(reset_btn)

        btn_layout.addStretch()

        cancel_btn = ModernButton("取消")
        cancel_btn.clicked.connect(self.reject)
        btn_layout.addWidget(cancel_btn)

        save_btn = ModernButton("保存", variant="primary")
        save_btn.clicked.connect(self._save_settings)
        btn_layout.addWidget(save_btn)

        layout.addLayout(btn_layout)

    def _apply_tab_style(self):
        c = design_system.colors
        r = design_system.RADIUS
        s = design_system.SPACING
        self.tab_widget.setStyleSheet(f"""
            QTabWidget::pane {{
                border: 1px solid {c['border_subtle']};
                border-radius: {r['sm']};
                background: {c['surface']};
                top: -1px;
            }}
            QTabBar::tab {{
                background: transparent;
                border: none;
                border-bottom: 2px solid transparent;
                padding: {s['sm']} {s['lg']};
                margin-right: 4px;
                color: {c['text_secondary']};
                font-size: 13px;
            }}
            QTabBar::tab:hover {{
                color: {c['text_primary']};
            }}
            QTabBar::tab:selected {{
                color: {c['primary']};
                border-bottom: 2px solid {c['primary']};
                font-weight: 600;
            }}
        """)

    def _create_general_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setSpacing(12)

        group = QGroupBox("输出设置")
        g_layout = QVBoxLayout(group)
        self.auto_open_check = QCheckBox("转换完成后自动打开输出目录")
        g_layout.addWidget(self.auto_open_check)
        self.show_notification_check = QCheckBox("显示转换完成通知")
        g_layout.addWidget(self.show_notification_check)
        layout.addWidget(group)

        lang_group = QGroupBox("语言")
        l_layout = QHBoxLayout(lang_group)
        l_layout.addWidget(QLabel("界面语言："))
        self.lang_combo = QComboBox()
        self.lang_combo.addItems(["简体中文", "English"])
        l_layout.addWidget(self.lang_combo, 1)
        layout.addWidget(lang_group)

        layout.addStretch()
        return tab

    def _create_image_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setSpacing(12)

        fmt_group = QGroupBox("默认输出格式")
        f_layout = QHBoxLayout(fmt_group)
        f_layout.addWidget(QLabel("格式："))
        self.default_format_combo = QComboBox()
        self.default_format_combo.addItems(["png", "jpg", "bmp", "webp", "gif", "ico", "tiff"])
        f_layout.addWidget(self.default_format_combo, 1)
        layout.addWidget(fmt_group)

        q_group = QGroupBox("默认压缩质量")
        q_layout = QHBoxLayout(q_group)
        q_layout.addWidget(QLabel("质量："))
        self.default_quality_spin = QSpinBox()
        self.default_quality_spin.setRange(1, 100)
        self.default_quality_spin.setSuffix("%")
        q_layout.addWidget(self.default_quality_spin, 1)
        layout.addWidget(q_group)

        out_group = QGroupBox("默认输出目录")
        o_layout = QHBoxLayout(out_group)
        self.default_output_edit = QLineEdit()
        self.default_output_edit.setPlaceholderText("留空则使用源文件目录")
        o_layout.addWidget(self.default_output_edit, 1)
        browse_btn = ModernButton("浏览")
        browse_btn.clicked.connect(self._browse_default_output)
        o_layout.addWidget(browse_btn)
        layout.addWidget(out_group)

        layout.addStretch()
        return tab

    def _create_appearance_tab(self):
        tab = QWidget()
        layout = QVBoxLayout(tab)
        layout.setSpacing(12)

        theme_group = QGroupBox("主题")
        t_layout = QVBoxLayout(theme_group)
        t_select = QHBoxLayout()
        t_select.addWidget(QLabel("颜色主题："))
        self.theme_combo = QComboBox()
        self.theme_combo.addItems(["亮色", "暗黑"])
        self.theme_combo.currentTextChanged.connect(self._on_theme_changed)
        t_select.addWidget(self.theme_combo, 1)
        t_layout.addLayout(t_select)
        hint = QLabel("切换主题将立即应用到整个应用程序")
        hint.setStyleSheet(f"color: {design_system.get_color('text_secondary')}; font-size: 12px;")
        t_layout.addWidget(hint)
        layout.addWidget(theme_group)

        font_group = QGroupBox("字体")
        f_layout = QVBoxLayout(font_group)
        f_size = QHBoxLayout()
        f_size.addWidget(QLabel("字体大小："))
        self.font_size_combo = QComboBox()
        self.font_size_combo.addItems(["小", "中", "大"])
        f_size.addWidget(self.font_size_combo, 1)
        f_layout.addLayout(f_size)
        layout.addWidget(font_group)

        layout.addStretch()
        return tab

    def _on_theme_changed(self, text):
        theme = "dark" if text == "暗黑" else "light"
        design_system.set_theme(theme)

    def _browse_default_output(self):
        folder = QFileDialog.getExistingDirectory(self, "选择默认输出目录")
        if folder:
            self.default_output_edit.setText(folder)

    def _load_settings(self):
        general = config_manager.get_general_config()
        self.auto_open_check.setChecked(general.get('auto_open_output', False))
        self.show_notification_check.setChecked(general.get('show_notifications', True))
        lang = general.get('language', 'zh_CN')
        self.lang_combo.setCurrentText("简体中文" if lang == "zh_CN" else "English")

        image = config_manager.get_image_config()
        self.default_format_combo.setCurrentText(image.get('output_format', 'png'))
        self.default_quality_spin.setValue(image.get('quality', 85))
        self.default_output_edit.setText(image.get('output_dir', ''))

        window = config_manager.get_window_config()
        theme = window.get('theme', 'light')
        self.theme_combo.setCurrentText("暗黑" if theme == "dark" else "亮色")
        font_size = window.get('font_size', 'medium')
        size_map = {'small': '小', 'medium': '中', 'large': '大'}
        self.font_size_combo.setCurrentText(size_map.get(font_size, '中'))

    def _save_settings(self):
        config_manager.set_general_config(
            auto_open_output=self.auto_open_check.isChecked(),
            show_notifications=self.show_notification_check.isChecked(),
            language='zh_CN' if self.lang_combo.currentText() == "简体中文" else 'en_US'
        )
        config_manager.set_image_config(
            output_format=self.default_format_combo.currentText(),
            quality=self.default_quality_spin.value(),
            output_dir=self.default_output_edit.text()
        )
        theme = "dark" if self.theme_combo.currentText() == "暗黑" else "light"
        size_map = {'小': 'small', '中': 'medium', '大': 'large'}
        config_manager.set_window_config(
            theme=theme,
            font_size=size_map.get(self.font_size_combo.currentText(), 'medium')
        )
        config_manager.save()
        QMessageBox.information(self, "提示", "设置已保存")
        self.accept()

    def _reset_settings(self):
        reply = QMessageBox.question(
            self, "确认重置", "确定要重置所有设置为默认值吗？",
            QMessageBox.Yes | QMessageBox.No, QMessageBox.No
        )
        if reply == QMessageBox.Yes:
            config_manager.reset_all()
            self._load_settings()
            QMessageBox.information(self, "提示", "设置已重置为默认值")

    def _update_styles(self):
        self.setStyleSheet(f"QDialog {{ background: {design_system.get_color('mica')}; }}")
        self._apply_tab_style()
