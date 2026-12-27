"""
通知组件模块 - 显示提示消息
"""

from PyQt5.QtWidgets import QWidget, QLabel, QHBoxLayout, QVBoxLayout, QGraphicsDropShadowEffect
from PyQt5.QtCore import Qt, QTimer, QPropertyAnimation, QEasingCurve, QPoint
from PyQt5.QtGui import QColor

from ui.design_system import design_system


class ToastNotification(QWidget):
    """通知提示组件"""

    # 通知类型
    INFO = "info"
    SUCCESS = "success"
    WARNING = "warning"
    ERROR = "error"

    def __init__(self, message: str, notification_type: str = "info", duration: int = 3000, parent=None):
        super().__init__(parent)
        self.message = message
        self.notification_type = notification_type
        self.duration = duration
        self._parent = parent

        self.setWindowFlags(Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool)
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.setAttribute(Qt.WA_ShowWithoutActivating)

        self._setup_ui()
        self._start_animation()

    def _setup_ui(self):
        """设置界面"""
        layout = QHBoxLayout(self)
        layout.setContentsMargins(16, 12, 16, 12)
        layout.setSpacing(10)

        # 图标
        icon_label = QLabel()
        icon_label.setFixedSize(20, 20)
        icon_label.setAlignment(Qt.AlignCenter)

        if self.notification_type == self.SUCCESS:
            icon_label.setText("✓")
            icon_label.setStyleSheet(f"""
                color: {design_system.get_color('success')};
                font-size: 16px;
                font-weight: bold;
                background: {design_system.get_color('success_light')};
                border-radius: 10px;
            """)
        elif self.notification_type == self.WARNING:
            icon_label.setText("!")
            icon_label.setStyleSheet(f"""
                color: {design_system.get_color('warning')};
                font-size: 16px;
                font-weight: bold;
                background: {design_system.get_color('warning_light')};
                border-radius: 10px;
            """)
        elif self.notification_type == self.ERROR:
            icon_label.setText("✕")
            icon_label.setStyleSheet(f"""
                color: {design_system.get_color('danger')};
                font-size: 16px;
                font-weight: bold;
                background: {design_system.get_color('danger_light')};
                border-radius: 10px;
            """)
        else:  # INFO
            icon_label.setText("i")
            icon_label.setStyleSheet(f"""
                color: {design_system.get_color('primary')};
                font-size: 16px;
                font-weight: bold;
                background: {design_system.get_color('primary_light')};
                border-radius: 10px;
            """)

        layout.addWidget(icon_label)

        # 消息文本
        message_label = QLabel(self.message)
        message_label.setWordWrap(True)
        message_label.setStyleSheet(f"""
            color: {design_system.get_color('text_primary')};
            font-size: {design_system.get_font_size('md')};
            background: transparent;
        """)
        layout.addWidget(message_label, 1)

        # 设置容器样式
        self.setStyleSheet(f"""
            QWidget {{
                background-color: {design_system.get_color('surface')};
                border: 1px solid {design_system.get_color('border')};
                border-radius: {design_system.get_radius('lg')};
            }}
        """)

        # 添加阴影效果
        shadow = QGraphicsDropShadowEffect(self)
        shadow.setBlurRadius(20)
        shadow.setColor(QColor(0, 0, 0, 30))
        shadow.setOffset(0, 4)
        self.setGraphicsEffect(shadow)

    def _start_animation(self):
        """开始动画"""
        # 计算位置（右上角）
        if self._parent:
            parent_rect = self._parent.geometry()
            x = parent_rect.right() - self.width() - 20
            y = parent_rect.top() + 20
        else:
            x = 100
            y = 100

        self.move(x, y - 20)  # 起始位置（稍微偏上）

        # 显示动画
        self._show_animation = QPropertyAnimation(self, b"pos")
        self._show_animation.setDuration(200)
        self._show_animation.setStartValue(QPoint(x, y - 20))
        self._show_animation.setEndValue(QPoint(x, y))
        self._show_animation.setEasingCurve(QEasingCurve.OutCubic)

        # 透明度动画
        self.setWindowOpacity(0.0)
        self._opacity_animation = QPropertyAnimation(self, b"windowOpacity")
        self._opacity_animation.setDuration(200)
        self._opacity_animation.setStartValue(0.0)
        self._opacity_animation.setEndValue(1.0)
        self._opacity_animation.setEasingCurve(QEasingCurve.OutCubic)

        # 启动动画
        self.show()
        self._show_animation.start()
        self._opacity_animation.start()

        # 设置自动关闭定时器
        QTimer.singleShot(self.duration, self._close_animation)

    def _close_animation(self):
        """关闭动画"""
        # 计算位置
        if self._parent:
            parent_rect = self._parent.geometry()
            x = parent_rect.right() - self.width() - 20
            y = parent_rect.top() + 20
        else:
            x = 100
            y = 100

        # 隐藏动画
        self._hide_animation = QPropertyAnimation(self, b"pos")
        self._hide_animation.setDuration(200)
        self._hide_animation.setStartValue(QPoint(x, y))
        self._hide_animation.setEndValue(QPoint(x, y - 20))
        self._hide_animation.setEasingCurve(QEasingCurve.InCubic)

        # 透明度动画
        self._hide_opacity_animation = QPropertyAnimation(self, b"windowOpacity")
        self._hide_opacity_animation.setDuration(200)
        self._hide_opacity_animation.setStartValue(1.0)
        self._hide_opacity_animation.setEndValue(0.0)
        self._hide_opacity_animation.setEasingCurve(QEasingCurve.InCubic)
        self._hide_opacity_animation.finished.connect(self.close)

        # 启动动画
        self._hide_animation.start()
        self._hide_opacity_animation.start()


class ToastManager:
    """通知管理器"""

    _instance = None
    _toasts = []
    _parent = None
    _max_visible = 3
    _spacing = 10

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def set_parent(self, parent):
        """设置父窗口"""
        self._parent = parent

    def show_info(self, message: str, duration: int = 3000):
        """显示信息通知"""
        self._show(message, ToastNotification.INFO, duration)

    def show_success(self, message: str, duration: int = 3000):
        """显示成功通知"""
        self._show(message, ToastNotification.SUCCESS, duration)

    def show_warning(self, message: str, duration: int = 3000):
        """显示警告通知"""
        self._show(message, ToastNotification.WARNING, duration)

    def show_error(self, message: str, duration: int = 3000):
        """显示错误通知"""
        self._show(message, ToastNotification.ERROR, duration)

    def _show(self, message: str, notification_type: str, duration: int):
        """显示通知"""
        if not self._parent:
            return

        # 清理已关闭的通知
        self._toasts = [t for t in self._toasts if t.isVisible()]

        # 如果达到最大显示数量，移除最旧的通知
        if len(self._toasts) >= self._max_visible:
            oldest = self._toasts.pop(0)
            oldest.close()

        # 创建新通知
        toast = ToastNotification(message, notification_type, duration, self._parent)
        self._toasts.append(toast)

        # 调整位置
        self._adjust_positions()

    def _adjust_positions(self):
        """调整通知位置"""
        if not self._parent or not self._toasts:
            return

        parent_rect = self._parent.geometry()
        x = parent_rect.right() - 300 - 20
        y = parent_rect.top() + 20

        for toast in self._toasts:
            if toast.isVisible():
                toast.move(x, y)
                y += toast.height() + self._spacing


# 全局通知管理器实例
toast_manager = ToastManager()
