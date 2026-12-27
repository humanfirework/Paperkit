"""
设计系统模块 - Windows 11 Fluent Design 风格
支持亮色/暗黑模式切换
"""

from PyQt5.QtCore import QObject, pyqtSignal


class DesignSystem(QObject):
    """设计系统管理器"""

    theme_changed = pyqtSignal(str)

    # Windows 11 风格亮色主题
    LIGHT_COLORS = {
        "primary": "#005FB8",
        "primary_hover": "#004E9A",
        "primary_pressed": "#003D7A",
        "primary_light": "rgba(0, 95, 184, 0.08)",
        "success": "#0F7B0F",
        "success_light": "rgba(15, 123, 15, 0.08)",
        "warning": "#9D5D00",
        "warning_light": "rgba(157, 93, 0, 0.08)",
        "danger": "#C42B1C",
        "danger_light": "rgba(196, 43, 28, 0.08)",
        "text_primary": "#1A1A1A",
        "text_secondary": "#5C5C5C",
        "text_tertiary": "#8A8A8A",
        "background": "#F3F3F3",
        "surface": "#FFFFFF",
        "surface_secondary": "#F9F9F9",
        "surface_tertiary": "#F0F0F0",
        "border": "#E0E0E0",
        "border_hover": "#C8C8C8",
        "border_subtle": "#EBEBEB",
        "overlay": "rgba(0, 0, 0, 0.04)",
        "overlay_hover": "rgba(0, 0, 0, 0.06)",
        "overlay_pressed": "rgba(0, 0, 0, 0.03)",
        "shadow": "rgba(0, 0, 0, 0.06)",
        "shadow_hover": "rgba(0, 0, 0, 0.1)",
        "mica": "#F3F3F3",
        "acrylic": "rgba(243, 243, 243, 0.85)",
        "divider": "#E8E8E8",
        "card_bg": "#FFFFFF",
        "card_shadow": "rgba(0, 0, 0, 0.04)",
        "nav_bg": "#F8F8F8",
        "nav_selected": "#FFFFFF",
        "scrollbar": "rgba(0, 0, 0, 0.12)",
        "scrollbar_hover": "rgba(0, 0, 0, 0.2)",
    }

    # Windows 11 风格暗黑主题
    DARK_COLORS = {
        "primary": "#60CDFF",
        "primary_hover": "#7DD6FF",
        "primary_pressed": "#9BE0FF",
        "primary_light": "rgba(96, 205, 255, 0.1)",
        "success": "#6CCB5F",
        "success_light": "rgba(108, 203, 95, 0.1)",
        "warning": "#FCE100",
        "warning_light": "rgba(252, 225, 0, 0.1)",
        "danger": "#FF99A4",
        "danger_light": "rgba(255, 153, 164, 0.1)",
        "text_primary": "#FFFFFF",
        "text_secondary": "#B3B3B3",
        "text_tertiary": "#7A7A7A",
        "background": "#202020",
        "surface": "#2D2D2D",
        "surface_secondary": "#383838",
        "surface_tertiary": "#333333",
        "border": "#404040",
        "border_hover": "#555555",
        "border_subtle": "#383838",
        "overlay": "rgba(255, 255, 255, 0.06)",
        "overlay_hover": "rgba(255, 255, 255, 0.08)",
        "overlay_pressed": "rgba(255, 255, 255, 0.03)",
        "shadow": "rgba(0, 0, 0, 0.24)",
        "shadow_hover": "rgba(0, 0, 0, 0.32)",
        "mica": "#202020",
        "acrylic": "rgba(32, 32, 32, 0.85)",
        "divider": "#3A3A3A",
        "card_bg": "#2D2D2D",
        "card_shadow": "rgba(0, 0, 0, 0.16)",
        "nav_bg": "#282828",
        "nav_selected": "#333333",
        "scrollbar": "rgba(255, 255, 255, 0.12)",
        "scrollbar_hover": "rgba(255, 255, 255, 0.2)",
    }

    SPACING = {
        "xs": "4px",
        "sm": "8px",
        "md": "12px",
        "lg": "16px",
        "xl": "20px",
        "2xl": "24px",
        "3xl": "32px",
        "4xl": "48px",
    }

    RADIUS = {
        "none": "0px",
        "sm": "4px",
        "md": "8px",
        "lg": "8px",
        "xl": "12px",
        "2xl": "16px",
        "full": "9999px",
    }

    FONT = {
        "xs": "10px",
        "sm": "12px",
        "md": "13px",
        "lg": "14px",
        "xl": "16px",
        "2xl": "20px",
        "3xl": "24px",
        "4xl": "28px",
    }

    FONT_WEIGHT = {
        "normal": "400",
        "medium": "500",
        "semibold": "600",
        "bold": "700",
    }

    ANIMATION = {
        "fast": "100ms",
        "normal": "167ms",
        "slow": "250ms",
        "slower": "400ms",
    }

    def __init__(self):
        super().__init__()
        self._current_theme = "light"
        self._colors = self.LIGHT_COLORS.copy()

    @property
    def current_theme(self) -> str:
        return self._current_theme

    @property
    def colors(self) -> dict:
        return self._colors.copy()

    def set_theme(self, theme: str):
        if theme == self._current_theme:
            return
        if theme == "dark":
            self._colors = self.DARK_COLORS.copy()
        else:
            self._colors = self.LIGHT_COLORS.copy()
        self._current_theme = theme
        self.theme_changed.emit(theme)

    def toggle_theme(self):
        new_theme = "dark" if self._current_theme == "light" else "light"
        self.set_theme(new_theme)

    def get_color(self, name: str) -> str:
        return self._colors.get(name, "#000000")

    def get_spacing(self, name: str) -> str:
        return self.SPACING.get(name, "8px")

    def get_radius(self, name: str) -> str:
        return self.RADIUS.get(name, "4px")

    def get_font_size(self, name: str) -> str:
        return self.FONT.get(name, "13px")

    def generate_stylesheet(self) -> str:
        c = self._colors
        s = self.SPACING
        r = self.RADIUS
        f = self.FONT

        return f"""
        QMainWindow {{
            background: transparent;
        }}

        QWidget#mainContainer {{
            background-color: {c['mica']};
            border: 1px solid {c['border']};
            border-radius: {r['xl']};
        }}

        /* 标题栏 */
        QWidget#titleBar {{
            background: transparent;
            min-height: 48px;
        }}

        QLabel#windowTitle {{
            font-weight: 600;
            font-size: {f['lg']};
            color: {c['text_primary']};
            padding-left: {s['xl']};
        }}

        QPushButton#sysBtn {{
            background: transparent;
            border: none;
            border-radius: {r['sm']};
            padding: {s['sm']} {s['lg']};
            font-size: 12px;
            color: {c['text_secondary']};
            font-weight: 400;
            min-width: 46px;
            min-height: 32px;
        }}

        QPushButton#sysBtn:hover {{
            background-color: {c['overlay_hover']};
            color: {c['text_primary']};
        }}

        QPushButton#sysBtn:pressed {{
            background-color: {c['overlay_pressed']};
        }}

        QPushButton#closeBtn {{
            background: transparent;
            border: none;
            border-radius: {r['sm']};
            padding: {s['sm']} {s['lg']};
            font-size: 12px;
            color: {c['text_secondary']};
            min-width: 46px;
            min-height: 32px;
        }}

        QPushButton#closeBtn:hover {{
            background-color: #C42B1C;
            color: white;
        }}

        QPushButton#closeBtn:pressed {{
            background-color: #B22318;
            color: white;
        }}

        /* 导航面板 */
        QFrame#navPanel {{
            background-color: {c['nav_bg']};
            border-right: 1px solid {c['divider']};
        }}

        /* 内容面板 */
        QFrame#contentPanel {{
            background-color: {c['background']};
        }}

        /* 卡片 */
        QFrame#settingsCard {{
            background-color: {c['card_bg']};
            border: 1px solid {c['border_subtle']};
            border-radius: {r['md']};
        }}

        QFrame#settingsCard:hover {{
            border: 1px solid {c['border_hover']};
        }}

        /* 按钮 */
        QPushButton {{
            background-color: {c['surface']};
            border: 1px solid {c['border']};
            border-radius: {r['sm']};
            padding: {s['sm']} {s['lg']};
            font-weight: 400;
            font-size: {f['md']};
            color: {c['text_primary']};
            min-height: 32px;
        }}

        QPushButton:hover {{
            background-color: {c['overlay_hover']};
            border-color: {c['border_hover']};
        }}

        QPushButton:pressed {{
            background-color: {c['overlay_pressed']};
        }}

        QPushButton:disabled {{
            background-color: {c['surface_tertiary']};
            border-color: {c['border_subtle']};
            color: {c['text_tertiary']};
        }}

        /* 下拉框 */
        QComboBox {{
            background-color: {c['surface']};
            border: 1px solid {c['border']};
            border-radius: {r['sm']};
            padding: {s['sm']} {s['md']};
            padding-right: 32px;
            min-width: 120px;
            min-height: 32px;
            color: {c['text_primary']};
            font-size: {f['md']};
        }}

        QComboBox:hover {{
            background-color: {c['overlay_hover']};
            border-color: {c['border_hover']};
        }}

        QComboBox:focus {{
            border-color: {c['primary']};
        }}

        QComboBox::drop-down {{
            border: none;
            width: 32px;
            background: transparent;
        }}

        QComboBox::down-arrow {{
            image: none;
            border-left: 4px solid transparent;
            border-right: 4px solid transparent;
            border-top: 5px solid {c['text_tertiary']};
            margin-right: {s['sm']};
        }}

        QComboBox QAbstractItemView {{
            background-color: {c['surface']};
            border: 1px solid {c['border']};
            border-radius: {r['sm']};
            selection-background-color: {c['primary']};
            selection-color: white;
            padding: {s['xs']};
            outline: none;
        }}

        /* 输入框 */
        QSpinBox {{
            background-color: {c['surface']};
            border: 1px solid {c['border']};
            border-radius: {r['sm']};
            padding: {s['sm']} {s['md']};
            min-width: 80px;
            min-height: 32px;
            color: {c['text_primary']};
            font-size: {f['md']};
        }}

        QSpinBox:hover {{
            background-color: {c['overlay_hover']};
            border-color: {c['border_hover']};
        }}

        QSpinBox:focus {{
            border-color: {c['primary']};
        }}

        QSpinBox::up-button, QSpinBox::down-button {{
            background-color: transparent;
            border: none;
            width: 24px;
        }}

        QSpinBox::up-arrow, QSpinBox::down-arrow {{
            width: 8px;
            height: 8px;
        }}

        /* 行输入 */
        QLineEdit {{
            background-color: {c['surface']};
            border: 1px solid {c['border']};
            border-radius: {r['sm']};
            padding: {s['sm']} {s['md']};
            min-height: 32px;
            color: {c['text_primary']};
            font-size: {f['md']};
        }}

        QLineEdit:hover {{
            border-color: {c['border_hover']};
        }}

        QLineEdit:focus {{
            border-color: {c['primary']};
        }}

        /* 列表 */
        QListWidget {{
            background-color: {c['surface']};
            border: 1px solid {c['border_subtle']};
            border-radius: {r['md']};
            padding: {s['xs']};
            outline: none;
        }}

        QListWidget::item {{
            background-color: transparent;
            border-radius: {r['sm']};
            padding: {s['sm']} {s['md']};
            margin: 1px 0;
            color: {c['text_primary']};
            font-size: {f['md']};
        }}

        QListWidget::item:hover {{
            background-color: {c['overlay_hover']};
        }}

        QListWidget::item:selected {{
            background-color: {c['primary']};
            color: white;
        }}

        /* 进度条 */
        QProgressBar {{
            background-color: {c['border']};
            border: none;
            border-radius: 2px;
            height: 4px;
            text-align: center;
            color: transparent;
        }}

        QProgressBar::chunk {{
            background: {c['primary']};
            border-radius: 2px;
        }}

        /* 滑块 */
        QSlider::groove:horizontal {{
            background: {c['border']};
            height: 4px;
            border-radius: 2px;
        }}

        QSlider::handle:horizontal {{
            background: {c['surface']};
            border: 2px solid {c['primary']};
            width: 20px;
            height: 20px;
            margin: -8px 0;
            border-radius: 10px;
        }}

        QSlider::handle:horizontal:hover {{
            background: {c['surface']};
            border-color: {c['primary_hover']};
        }}

        QSlider::sub-page:horizontal {{
            background: {c['primary']};
            border-radius: 2px;
        }}

        QSlider::add-page:horizontal {{
            background: {c['border']};
            border-radius: 2px;
        }}

        /* 标签 */
        QLabel {{
            color: {c['text_primary']};
            background: transparent;
        }}

        QLabel#titleLabel {{
            font-size: {f['2xl']};
            font-weight: 600;
            color: {c['text_primary']};
        }}

        QLabel#subtitleLabel {{
            font-size: {f['sm']};
            color: {c['text_secondary']};
            font-weight: 400;
        }}

        QLabel#countLabel {{
            font-size: {f['md']};
            font-weight: 600;
            color: {c['primary']};
        }}

        QLabel#sectionTitle {{
            font-size: {f['md']};
            font-weight: 600;
            color: {c['primary']};
            padding: {s['sm']} 0 {s['xs']} 0;
        }}

        /* 滚动条 */
        QScrollBar:vertical {{
            background: transparent;
            width: 6px;
            margin: 0;
        }}

        QScrollBar::handle:vertical {{
            background: {c['scrollbar']};
            border-radius: 3px;
            min-height: 32px;
        }}

        QScrollBar::handle:vertical:hover {{
            background: {c['scrollbar_hover']};
        }}

        QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {{
            height: 0;
        }}

        QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {{
            background: transparent;
        }}

        QScrollBar:horizontal {{
            background: transparent;
            height: 6px;
            margin: 0;
        }}

        QScrollBar::handle:horizontal {{
            background: {c['scrollbar']};
            border-radius: 3px;
            min-width: 32px;
        }}

        QScrollBar::handle:horizontal:hover {{
            background: {c['scrollbar_hover']};
        }}

        QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal {{
            width: 0;
        }}

        QScrollBar::add-page:horizontal, QScrollBar::sub-page:horizontal {{
            background: transparent;
        }}

        /* 面板 */
        QFrame#panel, QFrame#leftPanel, QFrame#rightPanel {{
            background-color: {c['surface']};
            border: none;
            border-radius: {r['md']};
        }}

        QScrollArea {{
            background: transparent;
            border: none;
        }}

        QScrollArea QScrollBar {{
            background: transparent;
        }}

        /* 单选按钮 */
        QRadioButton {{
            spacing: {s['md']};
            color: {c['text_primary']};
            font-size: {f['md']};
            font-weight: 400;
            padding: {s['sm']} {s['md']};
        }}

        QRadioButton::indicator {{
            width: 20px;
            height: 20px;
            border-radius: 10px;
            border: 2px solid {c['border_hover']};
            background: {c['surface']};
        }}

        QRadioButton::indicator:hover {{
            border-color: {c['primary']};
        }}

        QRadioButton::indicator:checked {{
            border-color: {c['primary']};
            background: {c['primary']};
        }}

        /* 复选框 */
        QCheckBox {{
            spacing: {s['md']};
            color: {c['text_primary']};
            font-size: {f['md']};
        }}

        QCheckBox::indicator {{
            width: 20px;
            height: 20px;
            border-radius: {r['sm']};
            border: 1px solid {c['border_hover']};
            background: {c['surface']};
        }}

        QCheckBox::indicator:hover {{
            border-color: {c['primary']};
        }}

        QCheckBox::indicator:checked {{
            border-color: {c['primary']};
            background: {c['primary']};
        }}

        QCheckBox:disabled {{
            color: {c['text_tertiary']};
        }}

        QCheckBox::indicator:disabled {{
            border-color: {c['border_subtle']};
            background: {c['surface_tertiary']};
        }}

        /* 分组框 */
        QGroupBox {{
            background-color: {c['card_bg']};
            border: 1px solid {c['border_subtle']};
            border-radius: {r['md']};
            margin-top: {s['sm']};
            padding: {s['lg']};
            padding-top: {s['xl']};
            font-weight: 600;
            font-size: {f['md']};
            color: {c['text_primary']};
        }}

        QGroupBox::title {{
            subcontrol-origin: margin;
            subcontrol-position: top left;
            left: {s['lg']};
            padding: 0 {s['sm']};
            background-color: transparent;
            color: {c['text_primary']};
        }}

        /* 工具提示 */
        QToolTip {{
            background-color: {c['surface']};
            color: {c['text_primary']};
            border: 1px solid {c['border']};
            border-radius: {r['sm']};
            padding: {s['xs']} {s['sm']};
            font-size: {f['sm']};
        }}

        /* 标签页 */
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
            margin-right: 2px;
            color: {c['text_secondary']};
            font-size: {f['md']};
        }}

        QTabBar::tab:hover {{
            color: {c['text_primary']};
        }}

        QTabBar::tab:selected {{
            color: {c['primary']};
            border-bottom: 2px solid {c['primary']};
            font-weight: 600;
        }}

        /* 状态标签 */
        QLabel#statusSuccess {{
            color: {c['success']};
            font-weight: 600;
            font-size: {f['md']};
        }}

        QLabel#statusWarning {{
            color: {c['warning']};
            font-weight: 600;
            font-size: {f['md']};
        }}

        QLabel#statusError {{
            color: {c['danger']};
            font-weight: 600;
            font-size: {f['md']};
        }}
        """


design_system = DesignSystem()
