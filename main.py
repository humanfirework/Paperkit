"""
图片格式转换工具
支持批量转换、尺寸调整、质量压缩
"""

import sys
from pathlib import Path

# 确保模块路径正确
sys.path.insert(0, str(Path(__file__).parent))

from PyQt5.QtWidgets import QApplication
from PyQt5.QtCore import QTimer
from PyQt5.QtGui import QFont

from ui.design_system import design_system
from ui.splash_screen import AnimatedSplashScreen
from ui.main_window import MainWindow


def main():
    app = QApplication(sys.argv)
    app.setStyle('Fusion')

    # 应用现代化样式
    app.setStyleSheet(design_system.generate_stylesheet())

    # 设置全局字体
    font = QFont("Microsoft YaHei", 10)
    app.setFont(font)

    # 显示启动画面
    splash = AnimatedSplashScreen()
    splash.show()

    # 处理事件以确保启动画面显示
    app.processEvents()

    # 延迟显示主窗口
    def show_main():
        window = MainWindow()
        window.show()

        # 结束启动画面
        QTimer.singleShot(200, lambda: splash.finish(window))

    # 等待启动动画完成
    QTimer.singleShot(1500, show_main)

    sys.exit(app.exec_())


if __name__ == "__main__":
    main()
