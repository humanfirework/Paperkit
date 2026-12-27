"""
工作线程模块 - 处理后台转换任务
"""

from PyQt5.QtCore import QThread, pyqtSignal


class ConvertWorker(QThread):
    """图片转换工作线程"""
    progress = pyqtSignal(int, int, str)
    finished = pyqtSignal(int, int, list)

    def __init__(self, files, output_dir, output_format, quality, resize, keep_ratio, crop_rects=None):
        super().__init__()
        self.files = files
        self.output_dir = output_dir
        self.output_format = output_format
        self.quality = quality
        self.resize = resize
        self.keep_ratio = keep_ratio
        self.crop_rects = crop_rects or {}

    def run(self):
        from core.converter import batch_convert
        success, fail, errors = batch_convert(
            self.files,
            self.output_dir,
            self.output_format,
            self.quality,
            self.resize,
            self.keep_ratio,
            self.crop_rects,
            lambda c, t, m: self.progress.emit(c, t, m)
        )
        self.finished.emit(success, fail, errors)


class MPKGConvertWorker(QThread):
    """MPKG 转换工作线程"""
    progress = pyqtSignal(int, int, str)
    finished = pyqtSignal(int, int, list)

    def __init__(self, files, output_dir):
        super().__init__()
        self.files = files
        self.output_dir = output_dir

    def run(self):
        from core.mpkg_converter import batch_mpkg_to_mp4
        success, fail, errors = batch_mpkg_to_mp4(
            self.files,
            self.output_dir,
            lambda c, t, m: self.progress.emit(c, t, m)
        )
        self.finished.emit(success, fail, errors)


class NCMConvertWorker(QThread):
    """NCM 转换工作线程"""
    progress = pyqtSignal(int, int, str)
    finished = pyqtSignal(int, int, list)

    def __init__(self, files, output_dir, output_format='mp3'):
        super().__init__()
        self.files = files
        self.output_dir = output_dir
        self.output_format = output_format

    def run(self):
        from core.ncm_converter import batch_ncm_to_audio
        success, fail, errors = batch_ncm_to_audio(
            self.files,
            self.output_dir,
            self.output_format,
            lambda c, t, m: self.progress.emit(c, t, m)
        )
        self.finished.emit(success, fail, errors)
