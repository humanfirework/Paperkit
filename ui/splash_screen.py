"""
启动画面模块 - Windows 11 风格
"""

from PyQt5.QtWidgets import QSplashScreen
from PyQt5.QtCore import Qt, QTimer, QPropertyAnimation, QEasingCurve
from PyQt5.QtGui import (
    QPainter, QColor, QLinearGradient, QPainterPath, QBrush, QPen,
    QFont, QRadialGradient, QPixmap, QConicalGradient
)


class AnimatedSplashScreen(QSplashScreen):
    """Windows 11 风格启动画面"""

    def __init__(self):
        self.splash_w, self.splash_h = 440, 280
        splash_pix = QPixmap(self.splash_w, self.splash_h)
        splash_pix.fill(Qt.transparent)

        super().__init__(splash_pix, Qt.WindowStaysOnTopHint | Qt.FramelessWindowHint)
        self.setAttribute(Qt.WA_TranslucentBackground)

        self._progress = 0
        self._rotation_angle = 0

        self._timer = QTimer(self)
        self._timer.timeout.connect(self._update_animation)
        self._timer.start(16)

        self._draw_splash()

    def _draw_splash(self):
        pixmap = QPixmap(self.splash_w, self.splash_h)
        pixmap.fill(Qt.transparent)

        painter = QPainter(pixmap)
        painter.setRenderHint(QPainter.Antialiasing)
        painter.setRenderHint(QPainter.TextAntialiasing)
        painter.setRenderHint(QPainter.SmoothPixmapTransform)

        self._draw_background(painter)
        self._draw_border(painter)
        self._draw_logo(painter)
        self._draw_title(painter)
        self._draw_progress(painter)

        painter.end()
        self.setPixmap(pixmap)

    def _draw_background(self, painter):
        bg_path = QPainterPath()
        bg_path.addRoundedRect(4, 4, self.splash_w - 8, self.splash_h - 8, 12, 12)

        gradient = QLinearGradient(0, 0, self.splash_w, self.splash_h)
        gradient.setColorAt(0, QColor(249, 249, 249))
        gradient.setColorAt(1, QColor(243, 243, 243))
        painter.fillPath(bg_path, QBrush(gradient))

        highlight = QLinearGradient(0, 4, 0, 80)
        highlight.setColorAt(0, QColor(255, 255, 255, 160))
        highlight.setColorAt(1, QColor(255, 255, 255, 0))
        painter.fillPath(bg_path, QBrush(highlight))

    def _draw_border(self, painter):
        for i in range(2):
            alpha = 20 - i * 8
            pen = QPen(QColor(0, 95, 184, alpha), 1 + i)
            pen.setJoinStyle(Qt.RoundJoin)
            painter.setPen(pen)
            painter.drawRoundedRect(
                4 - i, 4 - i,
                self.splash_w - 8 + i * 2, self.splash_h - 8 + i * 2,
                12, 12
            )

        painter.setPen(QPen(QColor(200, 200, 200, 80), 1))
        painter.drawRoundedRect(4, 4, self.splash_w - 8, self.splash_h - 8, 12, 12)

    def _draw_logo(self, painter):
        cx, cy = self.splash_w // 2, 80

        painter.save()
        painter.translate(cx, cy)
        painter.rotate(self._rotation_angle)

        ring_gradient = QConicalGradient(0, 0, 0)
        ring_gradient.setColorAt(0, QColor(0, 95, 184, 180))
        ring_gradient.setColorAt(0.25, QColor(0, 120, 212, 180))
        ring_gradient.setColorAt(0.5, QColor(96, 205, 255, 180))
        ring_gradient.setColorAt(0.75, QColor(0, 120, 212, 180))
        ring_gradient.setColorAt(1, QColor(0, 95, 184, 180))

        pen = QPen(QBrush(ring_gradient), 3)
        pen.setCapStyle(Qt.RoundCap)
        painter.setPen(pen)
        painter.drawArc(-28, -28, 56, 56, 0, 5760)
        painter.restore()

        icon_gradient = QRadialGradient(cx, cy, 20)
        icon_gradient.setColorAt(0, QColor(0, 95, 184))
        icon_gradient.setColorAt(1, QColor(0, 75, 150))

        painter.setBrush(QBrush(icon_gradient))
        painter.setPen(Qt.NoPen)
        painter.drawEllipse(cx - 16, cy - 16, 32, 32)

        painter.setPen(Qt.white)
        painter.setFont(QFont("Microsoft YaHei", 14, QFont.Bold))
        painter.drawText(cx - 16, cy - 16, 32, 32, Qt.AlignCenter, "转")

    def _draw_title(self, painter):
        painter.setPen(QColor(0, 0, 0, 12))
        painter.setFont(QFont("Microsoft YaHei", 22, QFont.Bold))
        painter.drawText(self.splash_w // 2 - 120 + 1, 131, 240, 40, Qt.AlignCenter, "格式转换工具")

        painter.setPen(QColor(26, 26, 26))
        painter.setFont(QFont("Microsoft YaHei", 22, QFont.Bold))
        painter.drawText(self.splash_w // 2 - 120, 130, 240, 40, Qt.AlignCenter, "格式转换工具")

        painter.setPen(QColor(138, 138, 138))
        painter.setFont(QFont("Microsoft YaHei", 11))
        painter.drawText(self.splash_w // 2 - 120, 170, 240, 24, Qt.AlignCenter, "图片 · 视频 · 音乐 全能转换")

    def _draw_progress(self, painter):
        bar_x, bar_y = 80, 210
        bar_w, bar_h = self.splash_w - 160, 3

        painter.setPen(Qt.NoPen)
        painter.setBrush(QColor(224, 224, 224))
        painter.drawRoundedRect(bar_x, bar_y, bar_w, bar_h, 2, 2)

        progress_gradient = QLinearGradient(bar_x, 0, bar_x + bar_w, 0)
        progress_gradient.setColorAt(0, QColor(0, 95, 184))
        progress_gradient.setColorAt(1, QColor(0, 120, 212))

        painter.setBrush(QBrush(progress_gradient))
        pw = int(bar_w * self._progress / 100)
        if pw > 0:
            painter.drawRoundedRect(bar_x, bar_y, pw, bar_h, 2, 2)

        painter.setPen(QColor(138, 138, 138))
        painter.setFont(QFont("Microsoft YaHei", 9))
        painter.drawText(bar_x, bar_y + 14, bar_w, 16, Qt.AlignCenter, f"正在启动... {int(self._progress)}%")

    def _update_animation(self):
        self._rotation_angle += 2
        if self._rotation_angle >= 360:
            self._rotation_angle = 0

        if self._progress < 100:
            self._progress += 1.5
            if self._progress > 100:
                self._progress = 100

        self._draw_splash()

    def set_progress(self, value):
        self._progress = min(100, max(0, value))
        self._draw_splash()

    def finish(self, widget):
        self._timer.stop()

        self._fade_out = QPropertyAnimation(self, b"windowOpacity")
        self._fade_out.setDuration(300)
        self._fade_out.setStartValue(1.0)
        self._fade_out.setEndValue(0.0)
        self._fade_out.setEasingCurve(QEasingCurve.OutCubic)
        self._fade_out.finished.connect(lambda w=widget: QSplashScreen.finish(self, w))
        self._fade_out.start()
