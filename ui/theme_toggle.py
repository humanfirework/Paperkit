"""
主题切换组件 - 支持亮色/暗黑模式切换
"""

from PyQt5.QtWidgets import QWidget, QHBoxLayout, QLabel, QPushButton
from PyQt5.QtCore import Qt, QPropertyAnimation, QEasingCurve, pyqtProperty
from PyQt5.QtGui import QPainter, QColor, QBrush, QPen

from ui.design_system import design_system


class ThemeToggle(QWidget):
    """主题切换开关"""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setFixedSize(56, 28)
        self.setCursor(Qt.PointingHandCursor)

        self._checked = design_system.current_theme == "dark"
        self._circle_position = 24 if self._checked else 4

        self._setup_ui()
        design_system.theme_changed.connect(self._on_theme_changed)

    def _setup_ui(self):
        """设置界面"""
        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)

    def _on_theme_changed(self, theme: str):
        """主题变化回调"""
        self._checked = theme == "dark"
        target_pos = 24 if self._checked else 4
        self._animate_circle(target_pos)

    def _animate_circle(self, target_pos: int):
        """动画移动圆形指示器"""
        self._animation = QPropertyAnimation(self, b"circle_position")
        self._animation.setDuration(200)
        self._animation.setStartValue(self._circle_position)
        self._animation.setEndValue(target_pos)
        self._animation.setEasingCurve(QEasingCurve.OutCubic)
        self._animation.start()

    def get_circle_position(self):
        return self._circle_position

    def set_circle_position(self, pos):
        self._circle_position = pos
        self.update()

    circle_position = pyqtProperty(float, get_circle_position, set_circle_position)

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            design_system.toggle_theme()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)

        c = design_system.colors

        # 绘制背景
        if self._checked:
            bg_color = QColor(c['primary'])
        else:
            bg_color = QColor(c['border'])

        painter.setBrush(QBrush(bg_color))
        painter.setPen(Qt.NoPen)
        painter.drawRoundedRect(0, 0, self.width(), self.height(), 14, 14)

        # 绘制圆形指示器
        painter.setBrush(QBrush(QColor(c['surface'])))
        painter.drawEllipse(int(self._circle_position), 4, 20, 20)

        # 绘制图标
        painter.setPen(QColor(c['text_secondary']))
        if self._checked:
            # 月亮图标
            painter.drawText(int(self._circle_position), 4, 20, 20, Qt.AlignCenter, "🌙")
        else:
            # 太阳图标
            painter.drawText(int(self._circle_position), 4, 20, 20, Qt.AlignCenter, "☀️")


class ThemeToggleButton(QPushButton):
    """主题切换按钮（更简单的实现）"""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setFixedSize(36, 36)
        self.setCursor(Qt.PointingHandCursor)
        self.setToolTip("切换主题")

        self._update_icon()
        self.clicked.connect(self._toggle_theme)
        design_system.theme_changed.connect(lambda: self._update_icon())

    def _toggle_theme(self):
        """切换主题"""
        design_system.toggle_theme()

    def _update_icon(self):
        """更新图标"""
        c = design_system.colors
        if design_system.current_theme == "dark":
            self.setText("🌙")
            self.setStyleSheet(f"""
                QPushButton {{
                    background: {c['overlay']};
                    border: none;
                    border-radius: 18px;
                    font-size: 18px;
                    padding: 0;
                }}
                QPushButton:hover {{
                    background: {c['overlay_hover']};
                }}
            """)
        else:
            self.setText("☀️")
            self.setStyleSheet(f"""
                QPushButton {{
                    background: transparent;
                    border: none;
                    border-radius: 18px;
                    font-size: 18px;
                    padding: 0;
                }}
                QPushButton:hover {{
                    background: {c['overlay']};
                }}
            """)


class ThemeSwitcher(QWidget):
    """主题切换器（带标签）"""

    def __init__(self, parent=None):
        super().__init__(parent)
        self._setup_ui()
        design_system.theme_changed.connect(self._update_label)

    def _setup_ui(self):
        """设置界面"""
        layout = QHBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)

        self.label = QLabel("主题")
        self.label.setStyleSheet(f"""
            font-size: {design_system.get_font_size('md')};
            color: {design_system.get_color('text_secondary')};
        """)
        layout.addWidget(self.label)

        self.toggle = ThemeToggle()
        layout.addWidget(self.toggle)

    def _update_label(self, theme: str):
        """更新标签"""
        self.label.setStyleSheet(f"""
            font-size: {design_system.get_font_size('md')};
            color: {design_system.get_color('text_secondary')};
        """)
