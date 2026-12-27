"""
现代化自定义组件库 - Windows 11 Fluent Design 风格
"""

import os
from PyQt5.QtWidgets import (
    QPushButton, QWidget, QVBoxLayout, QHBoxLayout, QLabel,
    QListWidget, QListWidgetItem, QStackedWidget, QFrame,
    QGraphicsDropShadowEffect, QGraphicsOpacityEffect,
    QAbstractItemView, QApplication
)
from PyQt5.QtCore import (
    Qt, QPropertyAnimation, QEasingCurve, QTimer, pyqtSignal, QSize
)
from PyQt5.QtGui import (
    QColor, QPainter, QLinearGradient, QBrush, QPen, QFont,
    QDragEnterEvent, QDropEvent, QPainterPath, QRadialGradient
)

from ui.design_system import design_system


class ModernButton(QPushButton):
    """现代化按钮"""

    def __init__(self, text="", parent=None, variant="default", icon_text=None):
        super().__init__(text, parent)
        self.variant = variant
        self.icon_text = icon_text
        self.setCursor(Qt.PointingHandCursor)
        self._setup_style()

        self._shadow = QGraphicsDropShadowEffect(self)
        self._shadow.setBlurRadius(12)
        self._shadow.setOffset(0, 2)
        self._shadow.setColor(QColor(0, 0, 0, 16))
        self.setGraphicsEffect(self._shadow)
        self._shadow.setEnabled(False)

        design_system.theme_changed.connect(lambda: self._setup_style())

    def _setup_style(self):
        c = design_system.colors
        s = design_system.SPACING
        r = design_system.RADIUS
        f = design_system.FONT

        if self.variant == "primary":
            self.setStyleSheet(f"""
                QPushButton {{
                    background: {c['primary']};
                    border: none;
                    border-radius: {r['sm']};
                    color: white;
                    font-size: {f['md']};
                    font-weight: 600;
                    padding: {s['sm']} {s['xl']};
                    min-height: 32px;
                }}
                QPushButton:hover {{
                    background: {c['primary_hover']};
                }}
                QPushButton:pressed {{
                    background: {c['primary_pressed']};
                }}
                QPushButton:disabled {{
                    background: {c['text_tertiary']};
                    color: {c['surface']};
                }}
            """)
        elif self.variant == "danger":
            self.setStyleSheet(f"""
                QPushButton {{
                    background: transparent;
                    border: 1px solid {c['danger']};
                    border-radius: {r['sm']};
                    color: {c['danger']};
                    font-size: {f['md']};
                    font-weight: 400;
                    padding: {s['sm']} {s['xl']};
                    min-height: 32px;
                }}
                QPushButton:hover {{
                    background: {c['danger_light']};
                }}
                QPushButton:pressed {{
                    background: {c['danger_light']};
                }}
            """)
        elif self.variant == "ghost":
            self.setStyleSheet(f"""
                QPushButton {{
                    background: transparent;
                    border: none;
                    border-radius: {r['sm']};
                    color: {c['text_secondary']};
                    font-size: {f['md']};
                    font-weight: 400;
                    padding: {s['xs']} {s['md']};
                }}
                QPushButton:hover {{
                    background: {c['overlay_hover']};
                    color: {c['text_primary']};
                }}
            """)
        else:
            self.setStyleSheet(f"""
                QPushButton {{
                    background: {c['surface']};
                    border: 1px solid {c['border']};
                    border-radius: {r['sm']};
                    color: {c['text_primary']};
                    font-size: {f['md']};
                    font-weight: 400;
                    padding: {s['sm']} {s['xl']};
                    min-height: 32px;
                }}
                QPushButton:hover {{
                    background: {c['overlay_hover']};
                    border-color: {c['border_hover']};
                }}
                QPushButton:pressed {{
                    background: {c['overlay_pressed']};
                }}
            """)

    def enterEvent(self, event):
        self._shadow.setEnabled(True)
        super().enterEvent(event)

    def leaveEvent(self, event):
        self._shadow.setEnabled(False)
        super().leaveEvent(event)


class SettingsCard(QFrame):
    """设置卡片容器"""

    def __init__(self, title, parent=None, icon=None):
        super().__init__(parent)
        self.setObjectName("settingsCard")
        self._setup_style()

        self.main_layout = QVBoxLayout(self)
        self.main_layout.setContentsMargins(16, 14, 16, 14)
        self.main_layout.setSpacing(10)

        header_layout = QHBoxLayout()
        header_layout.setSpacing(8)

        if icon:
            icon_label = QLabel(icon)
            icon_label.setStyleSheet(f"""
                font-size: {design_system.get_font_size('lg')};
                color: {design_system.get_color('primary')};
                padding: 0;
            """)
            header_layout.addWidget(icon_label)

        self.title_label = QLabel(title)
        self.title_label.setStyleSheet(f"""
            font-size: {design_system.get_font_size('md')};
            font-weight: 600;
            color: {design_system.get_color('text_primary')};
            padding: 0;
        """)
        header_layout.addWidget(self.title_label)
        header_layout.addStretch()

        self.main_layout.addLayout(header_layout)

        design_system.theme_changed.connect(lambda: self._setup_style())
        design_system.theme_changed.connect(lambda: self._update_title_style())

    def _setup_style(self):
        c = design_system.colors
        r = design_system.RADIUS
        self.setStyleSheet(f"""
            QFrame#settingsCard {{
                background-color: {c['card_bg']};
                border: 1px solid {c['border_subtle']};
                border-radius: {r['md']};
            }}
            QFrame#settingsCard:hover {{
                border: 1px solid {c['border_hover']};
            }}
        """)

    def _update_title_style(self):
        self.title_label.setStyleSheet(f"""
            font-size: {design_system.get_font_size('md')};
            font-weight: 600;
            color: {design_system.get_color('text_primary')};
            padding: 0;
        """)

    def addWidget(self, widget):
        self.main_layout.addWidget(widget)

    def addLayout(self, layout):
        self.main_layout.addLayout(layout)


class FileListWidget(QListWidget):
    """支持拖拽的文件列表"""

    files_dropped = pyqtSignal(list)

    def __init__(self, parent=None, mode='image'):
        super().__init__(parent)
        self.setObjectName("dropArea")
        self.setAcceptDrops(True)
        self.setDragDropMode(QAbstractItemView.DropOnly)
        self.setDropIndicatorShown(True)
        self.setSelectionMode(QAbstractItemView.ExtendedSelection)
        self.setSpacing(2)
        self.setVerticalScrollMode(QAbstractItemView.ScrollPerPixel)
        self._mode = mode
        self._original_style = ""
        self._drag_highlight = False

        from core.converter import is_supported_file
        from core.mpkg_converter import is_mpkg_file
        from core.ncm_converter import is_ncm_file
        self._is_supported_file = is_supported_file
        self._is_mpkg_file = is_mpkg_file
        self._is_ncm_file = is_ncm_file

    def set_mode(self, mode: str):
        self._mode = mode

    def dragEnterEvent(self, event: QDragEnterEvent):
        if event.mimeData().hasUrls():
            event.accept()
            event.acceptProposedAction()
            self._original_style = self.styleSheet()
            c = design_system.colors
            self.setStyleSheet(f"""
                QListWidget#dropArea {{
                    border: 2px dashed {c['primary']};
                    background-color: {c['primary_light']};
                }}
            """)
            self._drag_highlight = True
        else:
            event.ignore()

    def dragMoveEvent(self, event):
        if event.mimeData().hasUrls():
            event.accept()
            event.acceptProposedAction()
        else:
            event.ignore()

    def dragLeaveEvent(self, event):
        if self._drag_highlight:
            self.setStyleSheet(self._original_style)
            self._drag_highlight = False

    def dropEvent(self, event: QDropEvent):
        if self._drag_highlight:
            self.setStyleSheet(self._original_style)
            self._drag_highlight = False

        files = []
        for url in event.mimeData().urls():
            path = url.toLocalFile()
            if self._mode == 'mpkg':
                if os.path.isfile(path):
                    if self._is_mpkg_file(path):
                        files.append(path)
                elif os.path.isdir(path):
                    for root, _, fns in os.walk(path):
                        for fn in fns:
                            fp = os.path.join(root, fn)
                            if self._is_mpkg_file(fp):
                                files.append(fp)
            elif self._mode == 'ncm':
                if os.path.isfile(path):
                    if self._is_ncm_file(path):
                        files.append(path)
                elif os.path.isdir(path):
                    for root, _, fns in os.walk(path):
                        for fn in fns:
                            fp = os.path.join(root, fn)
                            if self._is_ncm_file(fp):
                                files.append(fp)
            else:
                if os.path.isfile(path) and self._is_supported_file(path):
                    files.append(path)
                elif os.path.isdir(path):
                    for root, _, fns in os.walk(path):
                        for fn in fns:
                            fp = os.path.join(root, fn)
                            if self._is_supported_file(fp):
                                files.append(fp)

        if files:
            self.files_dropped.emit(files)
        event.accept()

    def keyPressEvent(self, event):
        if event.key() == Qt.Key_Delete:
            self.remove_selected()
        else:
            super().keyPressEvent(event)

    def remove_selected(self):
        for item in self.selectedItems():
            self.takeItem(self.row(item))


class StatusLabel(QLabel):
    """状态标签"""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setAlignment(Qt.AlignCenter)
        self._status = "default"
        self._setup_style()

    def set_status(self, status: str, text: str = None):
        self._status = status
        if text:
            self.setText(text)
        self._setup_style()

    def _setup_style(self):
        c = design_system.colors
        f = design_system.FONT
        if self._status == "success":
            self.setStyleSheet(f"color: {c['success']}; font-weight: 600; font-size: {f['md']};")
        elif self._status == "warning":
            self.setStyleSheet(f"color: {c['warning']}; font-weight: 600; font-size: {f['md']};")
        elif self._status == "error":
            self.setStyleSheet(f"color: {c['danger']}; font-weight: 600; font-size: {f['md']};")
        else:
            self.setStyleSheet(f"color: {c['text_secondary']}; font-size: {f['sm']};")


class AnimatedStackedWidget(QStackedWidget):
    """带切换动画的堆栈窗口"""

    def __init__(self, parent=None):
        super().__init__(parent)
        self._animation = None
        self._opacity_effects = {}

    def _get_opacity_effect(self, widget):
        if widget not in self._opacity_effects:
            effect = QGraphicsOpacityEffect(widget)
            effect.setOpacity(1.0)
            widget.setGraphicsEffect(effect)
            self._opacity_effects[widget] = effect
        return self._opacity_effects[widget]

    def setCurrentIndex(self, index):
        if index == self.currentIndex():
            return
        target = self.widget(index)
        if target is None:
            return
        current = self.currentWidget()
        if current is None:
            super().setCurrentIndex(index)
            return

        effect = self._get_opacity_effect(target)
        effect.setOpacity(0.0)
        super().setCurrentIndex(index)

        self._animation = QPropertyAnimation(effect, b"opacity")
        self._animation.setDuration(167)
        self._animation.setStartValue(0.0)
        self._animation.setEndValue(1.0)
        self._animation.setEasingCurve(QEasingCurve.OutCubic)
        self._animation.start()


class EmptyStateWidget(QWidget):
    """空状态占位组件"""

    def __init__(self, icon="📁", title="暂无文件", subtitle="拖拽文件到此处或点击添加", parent=None):
        super().__init__(parent)
        layout = QVBoxLayout(self)
        layout.setSpacing(12)
        layout.setAlignment(Qt.AlignCenter)

        icon_label = QLabel(icon)
        icon_label.setAlignment(Qt.AlignCenter)
        icon_label.setStyleSheet(f"font-size: 40px; color: {design_system.get_color('text_tertiary')};")
        layout.addWidget(icon_label)

        title_label = QLabel(title)
        title_label.setAlignment(Qt.AlignCenter)
        title_label.setStyleSheet(f"""
            font-size: {design_system.get_font_size('lg')};
            font-weight: 600;
            color: {design_system.get_color('text_primary')};
        """)
        layout.addWidget(title_label)

        subtitle_label = QLabel(subtitle)
        subtitle_label.setAlignment(Qt.AlignCenter)
        subtitle_label.setStyleSheet(f"""
            font-size: {design_system.get_font_size('md')};
            color: {design_system.get_color('text_secondary')};
        """)
        layout.addWidget(subtitle_label)


class ProgressBarWithStatus(QWidget):
    """带状态的进度条"""

    def __init__(self, parent=None):
        super().__init__(parent)
        layout = QVBoxLayout(self)
        layout.setSpacing(6)
        layout.setContentsMargins(0, 0, 0, 0)

        self.progress_bar = QProgressBar()
        self.progress_bar.setVisible(False)
        self.progress_bar.setFixedHeight(4)
        layout.addWidget(self.progress_bar)

        self.status_label = StatusLabel()
        layout.addWidget(self.status_label)

    def show_progress(self, maximum):
        self.progress_bar.setMaximum(maximum)
        self.progress_bar.setValue(0)
        self.progress_bar.setVisible(True)
        self.status_label.set_status("default", "准备中...")

    def update_progress(self, current, total, message=""):
        if hasattr(self, '_prog_anim'):
            self._prog_anim.stop()
        self._prog_anim = QPropertyAnimation(self.progress_bar, b"value")
        self._prog_anim.setDuration(150)
        self._prog_anim.setStartValue(self.progress_bar.value())
        self._prog_anim.setEndValue(current)
        self._prog_anim.setEasingCurve(QEasingCurve.OutCubic)
        self._prog_anim.start()
        pct = int(current / total * 100) if total > 0 else 0
        txt = f"正在处理 {current}/{total} ({pct}%)"
        if message:
            txt += f" - {message}"
        self.status_label.set_status("default", txt)

    def finish_progress(self, success, fail, errors=None):
        self.progress_bar.setVisible(False)
        if fail == 0:
            self.status_label.set_status("success", f"完成！成功处理 {success} 个文件")
        else:
            self.status_label.set_status("warning", f"完成：成功 {success}，失败 {fail}")
