"""
配置管理模块 - 管理应用程序设置的持久化
"""

import json
import os
from pathlib import Path
from typing import Any, Dict, Optional


class ConfigManager:
    """配置管理器"""

    _instance = None
    _config: Dict[str, Any] = {}
    _config_path: Path = None

    def __new__(cls):
        """单例模式"""
        if cls._instance is None:
            cls._instance = super().__new__(cls)
            cls._instance._initialize()
        return cls._instance

    def _initialize(self):
        """初始化配置管理器"""
        # 配置文件路径
        appdata = os.environ.get('APPDATA', '')
        if appdata:
            self._config_path = Path(appdata) / 'WallPaperConverter' / 'config.json'
        else:
            self._config_path = Path.home() / '.wallpaper_converter' / 'config.json'

        # 默认配置
        self._defaults = {
            # 窗口设置
            'window': {
                'width': 1100,
                'height': 750,
                'maximized': False,
                'theme': 'light',  # 'light' or 'dark'
            },

            # 图片转换设置
            'image': {
                'output_format': 'png',
                'quality': 85,
                'resize_enabled': False,
                'width': 800,
                'height': 600,
                'keep_ratio': True,
                'crop_enabled': False,
                'output_dir': '',
            },

            # MPKG 设置
            'mpkg': {
                'output_dir': '',
            },

            # NCM 设置
            'ncm': {
                'output_format': 'mp3',
                'output_dir': '',
            },

            # 通用设置
            'general': {
                'auto_open_output': False,
                'show_notifications': True,
                'language': 'zh_CN',
            },
        }

        # 加载配置
        self._config = self._defaults.copy()
        self.load()

    def load(self):
        """从文件加载配置"""
        try:
            if self._config_path.exists():
                with open(self._config_path, 'r', encoding='utf-8') as f:
                    saved_config = json.load(f)
                    self._merge_config(self._config, saved_config)
        except Exception as e:
            print(f"Warning: Failed to load config: {e}")

    def save(self):
        """保存配置到文件"""
        try:
            # 确保目录存在
            self._config_path.parent.mkdir(parents=True, exist_ok=True)

            with open(self._config_path, 'w', encoding='utf-8') as f:
                json.dump(self._config, f, indent=2, ensure_ascii=False)
        except Exception as e:
            print(f"Warning: Failed to save config: {e}")

    def _merge_config(self, base: dict, override: dict):
        """递归合并配置"""
        for key, value in override.items():
            if key in base and isinstance(base[key], dict) and isinstance(value, dict):
                self._merge_config(base[key], value)
            else:
                base[key] = value

    def get(self, key: str, default: Any = None) -> Any:
        """
        获取配置值
        支持点号分隔的键路径，如 'image.quality'
        """
        keys = key.split('.')
        value = self._config

        for k in keys:
            if isinstance(value, dict) and k in value:
                value = value[k]
            else:
                return default

        return value

    def set(self, key: str, value: Any):
        """
        设置配置值
        支持点号分隔的键路径，如 'image.quality'
        """
        keys = key.split('.')
        config = self._config

        for k in keys[:-1]:
            if k not in config:
                config[k] = {}
            config = config[k]

        config[keys[-1]] = value

    def get_window_config(self) -> Dict[str, Any]:
        """获取窗口配置"""
        return self._config.get('window', {}).copy()

    def set_window_config(self, **kwargs):
        """设置窗口配置"""
        window_config = self._config.get('window', {})
        window_config.update(kwargs)
        self._config['window'] = window_config

    def get_image_config(self) -> Dict[str, Any]:
        """获取图片转换配置"""
        return self._config.get('image', {}).copy()

    def set_image_config(self, **kwargs):
        """设置图片转换配置"""
        image_config = self._config.get('image', {})
        image_config.update(kwargs)
        self._config['image'] = image_config

    def get_mpkg_config(self) -> Dict[str, Any]:
        """获取MPKG配置"""
        return self._config.get('mpkg', {}).copy()

    def set_mpkg_config(self, **kwargs):
        """设置MPKG配置"""
        mpkg_config = self._config.get('mpkg', {})
        mpkg_config.update(kwargs)
        self._config['mpkg'] = mpkg_config

    def get_ncm_config(self) -> Dict[str, Any]:
        """获取NCM配置"""
        return self._config.get('ncm', {}).copy()

    def set_ncm_config(self, **kwargs):
        """设置NCM配置"""
        ncm_config = self._config.get('ncm', {})
        ncm_config.update(kwargs)
        self._config['ncm'] = ncm_config

    def get_general_config(self) -> Dict[str, Any]:
        """获取通用配置"""
        return self._config.get('general', {}).copy()

    def set_general_config(self, **kwargs):
        """设置通用配置"""
        general_config = self._config.get('general', {})
        general_config.update(kwargs)
        self._config['general'] = general_config

    def reset(self, section: Optional[str] = None):
        """
        重置配置
        如果指定section，只重置该部分；否则重置全部
        """
        if section:
            if section in self._defaults:
                self._config[section] = self._defaults[section].copy()
        else:
            self._config = self._defaults.copy()

    def reset_all(self):
        """重置所有配置"""
        self._config = self._defaults.copy()
        self.save()


# 全局配置管理器实例
config_manager = ConfigManager()
