// [GitMark] 默认称呼为 GitMark；仅当本地存的是早期版本的出厂默认名时，回落到 GitMark
// （用户自己改过的名字不受影响，这两项只是历史出厂值，界面任何位置都不会出现）
const LEGACY_DEFAULT_NAMES = ['Sowhale'];
let userName = localStorage.getItem('userName') || 'GitMark';
if (LEGACY_DEFAULT_NAMES.includes(userName)) {
  userName = 'GitMark';
  localStorage.setItem('userName', userName);
}

// [v1.253] 主页时间与日期显示（时间 / 24-12 小时制 / 月-日 / 星期 / 农历月日）
const LUNAR_DAY_NAMES = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
];

function formatLunarMonthDay(date) {
  try {
    const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { month: 'long', day: 'numeric' })
      .formatToParts(date);
    const month = (parts.find(p => p.type === 'month') || {}).value || '';
    const day = parseInt((parts.find(p => p.type === 'day') || {}).value, 10);
    if (!month || !Number.isFinite(day)) return '';
    return `农历${month}${LUNAR_DAY_NAMES[day - 1] || `${day}日`}`;
  } catch (error) {
    return '';
  }
}

const DateTimeDisplay = {
  timer: null,

  init() {
    this.update();
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'sync' && (
        changes.showCurrentTime || changes.timeFormat24 ||
        changes.showMonthDay || changes.showWeekday || changes.showLunarDate
      )) {
        this.update();
      }
    });
    if (!this.timer) {
      this.timer = setInterval(() => this.update(), 30000);
    }
  },

  async update() {
    const container = document.getElementById('date-time-display');
    if (!container) return;

    const settings = await new Promise(resolve => chrome.storage.sync.get({
      showCurrentTime: false,
      timeFormat24: true,
      showMonthDay: false,
      showWeekday: false,
      showLunarDate: false
    }, resolve));

    const now = new Date();
    const lang = chrome.i18n.getUILanguage();
    const isChinese = lang.toLowerCase().startsWith('zh');

    // 第一行：时间（12 小时制把 AM/PM 做成小号上标）
    let timeText = '';
    let ampmText = '';
    if (settings.showCurrentTime) {
      const hours = now.getHours();
      const minutes = String(now.getMinutes()).padStart(2, '0');
      if (settings.timeFormat24) {
        timeText = `${String(hours).padStart(2, '0')}:${minutes}`;
      } else {
        ampmText = hours >= 12 ? 'PM' : 'AM';
        timeText = `${hours % 12 || 12}:${minutes}`;
      }
    }

    // 第二行：月-日 · 星期 · 农历
    const metaParts = [];
    if (settings.showMonthDay) {
      const month = now.getMonth() + 1;
      const day = now.getDate();
      metaParts.push(isChinese ? `${month}月${day}日` : `${month}-${day}`);
    }
    if (settings.showWeekday) {
      let weekday;
      try {
        weekday = new Intl.DateTimeFormat(lang, { weekday: 'long' }).format(now);
      } catch (error) {
        weekday = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()];
      }
      metaParts.push(weekday);
    }
    if (settings.showLunarDate) {
      const lunar = formatLunarMonthDay(now);
      if (lunar) metaParts.push(lunar);
    }

    container.innerHTML = '';
    container.dataset.hasTime = timeText ? '1' : '0';

    if (timeText) {
      const timeEl = document.createElement('div');
      timeEl.className = 'dt-time';
      const digits = document.createElement('span');
      digits.className = 'dt-digits';
      digits.textContent = timeText;
      timeEl.appendChild(digits);
      if (ampmText) {
        const suffix = document.createElement('span');
        suffix.className = 'dt-ampm';
        suffix.textContent = ampmText;
        timeEl.appendChild(suffix);
      }
      container.appendChild(timeEl);
    }

    if (metaParts.length) {
      const metaEl = document.createElement('div');
      metaEl.className = 'dt-meta';
      metaParts.forEach((text, index) => {
        if (index > 0) {
          const sep = document.createElement('span');
          sep.className = 'dt-sep';
          metaEl.appendChild(sep);
        }
        const item = document.createElement('span');
        item.className = 'dt-item';
        item.textContent = text;
        metaEl.appendChild(item);
      });
      container.appendChild(metaEl);
    }
  }
};

window.DateTimeDisplay = DateTimeDisplay;
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => DateTimeDisplay.init());
} else {
  DateTimeDisplay.init();
}

// 集中管理欢迎消息的颜色逻辑
const WelcomeManager = {
    colorCache: {
        lastBackground: null,
        lastTextColor: null
    },

    // 初始化方法
    initialize() {
        // 先检查欢迎语是否应该显示，再更新内容
        chrome.storage.sync.get(['showWelcomeMessage'], (result) => {
            const welcomeElement = document.getElementById('welcome-message');
            if (welcomeElement) {
                // 立即设置显示状态，避免闪烁
                welcomeElement.style.display = result.showWelcomeMessage !== false ? '' : 'none';
                
                // 只有在需要显示时才更新内容
                if (result.showWelcomeMessage !== false) {
                    this.updateWelcomeMessage(false); // 传入false表示不再检查显示状态
                }
            }
            
            // 继续其他初始化
            this.initializeColorCache();
            this.setupEventListeners();
            this.setupThemeChangeListener();
        });
    },

    // 更新欢迎消息
    updateWelcomeMessage(checkVisibility = true) {
        const now = new Date();
        const hours = now.getHours();
        let greeting;
        
        if (hours < 12) {
            greeting = window.getLocalizedMessage('morningGreeting');
        } else if (hours < 18) {
            greeting = window.getLocalizedMessage('afternoonGreeting');
        } else {
            greeting = window.getLocalizedMessage('eveningGreeting');
        }

        const welcomeMessage = `${greeting}, ${userName}`;
        const welcomeElement = document.getElementById('welcome-message');
        if (welcomeElement) {
            welcomeElement.textContent = welcomeMessage;
            
            // 只有在需要时才检查显示状态
            if (checkVisibility) {
                chrome.storage.sync.get(['showWelcomeMessage'], (result) => {
                    welcomeElement.style.display = result.showWelcomeMessage !== false ? '' : 'none';
                });
            }
            
            this.adjustTextColor(welcomeElement);
        }
    },

    // 初始化颜色缓存
    initializeColorCache() {
        const computedStyle = window.getComputedStyle(document.documentElement);
        const backgroundColor = computedStyle.backgroundColor;
        const backgroundImage = document.body.style.backgroundImage;
        
        // 计算初始文字颜色
        if (backgroundColor && backgroundColor !== 'rgba(0, 0, 0, 0)' && backgroundColor !== 'transparent') {
            const rgb = backgroundColor.match(/\d+/g);
            if (rgb && rgb.length >= 3) {
                const brightness = (parseInt(rgb[0]) * 0.299 + parseInt(rgb[1]) * 0.587 + parseInt(rgb[2]) * 0.114);
                this.colorCache.lastTextColor = brightness > 128 ? 'rgba(51, 51, 51, 0.9)' : 'rgba(255, 255, 255, 0.9)';
            }
        }
        
        this.colorCache.lastBackground = backgroundImage !== 'none' ? backgroundImage : backgroundColor;
        
        // 应用初始颜色
        const welcomeElement = document.getElementById('welcome-message');
        if (welcomeElement) {
            welcomeElement.style.color = this.colorCache.lastTextColor || 'rgba(51, 51, 51, 0.9)';
        }
    },

    // 调整文字颜色
    adjustTextColor(element) {
        const computedStyle = window.getComputedStyle(document.documentElement);
        const backgroundColor = computedStyle.backgroundColor;
        const backgroundImage = document.body.style.backgroundImage;
        const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark';
        
        // 处理纯色背景的情况
        if (!backgroundImage || backgroundImage === 'none') {
            // 如果是暗色模式，直接使用亮色文本
            if (isDarkMode) {
                element.style.color = 'rgba(255, 255, 255, 0.9)';
                this.colorCache.lastTextColor = 'rgba(255, 255, 255, 0.9)';
                return;
            }
            
            // 亮色模式下，根据背景色计算文字颜色
            let textColor = 'rgba(51, 51, 51, 0.9)'; // 默认深色文本
            
            if (backgroundColor && backgroundColor !== 'rgba(0, 0, 0, 0)' && backgroundColor !== 'transparent') {
                const rgb = backgroundColor.match(/\d+/g);
                if (rgb && rgb.length >= 3) {
                    const brightness = (parseInt(rgb[0]) * 0.299 + parseInt(rgb[1]) * 0.587 + parseInt(rgb[2]) * 0.114);
                    textColor = brightness > 128 ? 'rgba(51, 51, 51, 0.9)' : 'rgba(255, 255, 255, 0.9)';
                }
            }
            
            this.colorCache.lastTextColor = textColor;
            element.style.color = textColor;
            return;
        }

        // 处理壁纸背景的情况
        if (backgroundImage && backgroundImage !== 'none') {
            // 先检查缓存
            if (this.colorCache.lastBackground === backgroundImage && this.colorCache.lastTextColor) {
                element.style.color = this.colorCache.lastTextColor;
                // 如果有缓存，仍然进行新的计算，但不设置临时的白色文本
            } else {
                // 只有在没有缓存时才设置临时的白色文本
                element.style.color = 'rgba(255, 255, 255, 0.9)';
            }
            
            // 进行新的计算...
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.src = backgroundImage.slice(5, -2);
            
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                const sampleSize = 50;

                // 获取欢迎文字元素的位置和尺寸
                const elementRect = element.getBoundingClientRect();
                
                // 计算采样区域
                const sampleArea = {
                    x: Math.max(0, elementRect.x),
                    y: Math.max(0, elementRect.y),
                    width: Math.min(elementRect.width, window.innerWidth),
                    height: Math.min(elementRect.height, window.innerHeight)
                };

                // 设置画布尺寸
                canvas.width = sampleSize;
                canvas.height = sampleSize;

                // 计算图片在背景中的实际尺寸和位置
                const backgroundSize = getComputedStyle(document.body).backgroundSize;
                const backgroundPosition = getComputedStyle(document.body).backgroundPosition;
                
                // 计算图片的缩放比例
                const scale = {
                    x: img.width / window.innerWidth,
                    y: img.height / window.innerHeight
                };

                // 根据背景属性计算实际的采样区域
                const sourceArea = {
                    x: (sampleArea.x * scale.x),
                    y: (sampleArea.y * scale.y),
                    width: (sampleArea.width * scale.x),
                    height: (sampleArea.height * scale.y)
                };

                // 绘制采样区域到画布
                ctx.drawImage(
                    img,
                    sourceArea.x, sourceArea.y, sourceArea.width, sourceArea.height,  // 源图像区域
                    0, 0, sampleSize, sampleSize  // 目标画布区域
                );

                try {
                    const imageData = ctx.getImageData(0, 0, sampleSize, sampleSize);
                    const data = imageData.data;
                    let r = 0, g = 0, b = 0;
                    let count = 0;

                    // 计算采样区域的平均颜色
                    for (let x = 0, len = data.length; x < len; x += 4) {
                        r += data[x];
                        g += data[x + 1];
                        b += data[x + 2];
                        count++;
                    }

                    r = Math.floor(r / count);
                    g = Math.floor(g / count);
                    b = Math.floor(b / count);

                    const brightness = (r * 0.299 + g * 0.587 + b * 0.114);
                    console.log('[WelcomeManager] Sampled area color:', {
                        area: sampleArea,
                        color: {r, g, b},
                        brightness
                    });

                    const textColor = brightness > 128 ? 
                        'rgba(51, 51, 51, 0.9)' : 
                        'rgba(255, 255, 255, 0.9)';
                    
                    // 更新缓存和应用颜色
                    this.colorCache.lastBackground = backgroundImage;
                    this.colorCache.lastTextColor = textColor;
                    element.style.color = textColor;
                    element.style.transition = 'color 0.3s ease';
                } catch (error) {
                    console.error('分析背景颜色失败:', error, {
                        sampleArea,
                        sourceArea
                    });
                    element.style.color = 'rgba(255, 255, 255, 0.9)';
                }
            };

            img.onerror = () => {
                console.error('背景图片加载失败');
                if (!this.colorCache.lastTextColor) {
                    // 只有在没有缓存颜色时才设置默认颜色
                    element.style.color = 'rgba(255, 255, 255, 0.9)';
                }
            };

            // 在图片加载过程中先使用白色文本
            element.style.color = 'rgba(255, 255, 255, 0.9)';
            return;
        }
    },

    // 设置事件监听器
    setupEventListeners() {
        document.getElementById('welcome-message').addEventListener('click', () => {
            // 使用 chrome.i18n.getMessage 获取本地化的提示文本
            const newUserName = prompt(chrome.i18n.getMessage("namePrompt"), userName);
            if (newUserName && newUserName.trim() !== "") {
                userName = newUserName.trim();
                localStorage.setItem('userName', userName);
                this.updateWelcomeMessage();
            }
        });

        // 添加对欢迎消息内容变化的监听
        const welcomeElement = document.getElementById('welcome-message');
        if (welcomeElement) {
            const observer = new MutationObserver((mutations) => {
                mutations.forEach((mutation) => {
                    if (mutation.type === 'childList' || mutation.type === 'characterData') {
                        const currentText = welcomeElement.textContent;
                        // 检查是否缺少用户名
                        if (currentText && !currentText.includes(userName) && 
                            (currentText.includes('早上好') || currentText.includes('下午好') || currentText.includes('晚上好'))) {
                            this.updateWelcomeMessage();
                        }
                    }
                });
            });
            
            observer.observe(welcomeElement, {
                childList: true,
                characterData: true,
                subtree: true
            });
        }
    },

    // 添加主题变化监听方法
    setupThemeChangeListener() {
        const observer = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.attributeName === 'data-theme') {
                    const welcomeElement = document.getElementById('welcome-message');
                    if (welcomeElement) {
                        this.adjustTextColor(welcomeElement);
                    }
                }
            });
        });

        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-theme']
        });
    }
};

// 导出给其他模块使用的方法
window.WelcomeManager = WelcomeManager;

// DOM加载完成后初始化
document.addEventListener('DOMContentLoaded', () => {
    WelcomeManager.initialize();
    // 每分钟更新一次欢迎消息
    setInterval(() => WelcomeManager.updateWelcomeMessage(), 60000);
});
