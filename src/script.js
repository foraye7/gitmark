import { featureTips } from './feature-tips.js';
import { initGestureNavigation } from './gesture-navigation.js';
import { 
  SearchEngineManager, 
  updateSearchEngineIcon,
  setSearchEngineIcon,
  createSearchEngineDropdown, 
  initializeSearchEngineDialog,
  getSearchUrl,
  createTemporarySearchTabs,
  getSearchEngineIconPath
} from './search-engine-dropdown.js';

let bookmarkTreeNodes = [];
let defaultSearchEngine = 'google';
let contextMenu = null;
let currentBookmark = null;

// 使用单一的状态变量
let itemToDelete = null;

// Define and initialize the variables
let bookmarkFolderContextMenu = null;
let currentBookmarkFolder = null;
let lastStorageWrite = 0;
let pendingWrite = null;
const STORAGE_WRITE_INTERVAL = 1000; // 1秒的节流间隔

// [书签移动增强] 拖拽刚结束时需要短暂屏蔽卡片点击，避免拖完就跳转
let suppressClickUntil = 0;
// 在文件顶部添加导入语句
import { ICONS } from './icons.js';

// 解决函数未定义错误，将这些函数提升到全局范围
// 创建二维码函数
function createQRCode(url, bookmarkName) {
  // 创建一个模态来显示二维码
  const modal = document.createElement('div');
  modal.style.position = 'fixed';
  modal.style.left = '0';
  modal.style.top = '0';
  modal.style.width = '100%';
  modal.style.height = '100%';
  modal.style.backgroundColor = 'rgba(0,0,0,0.5)';
  modal.style.display = 'flex';
  modal.style.justifyContent = 'center';
  modal.style.alignItems = 'center';
  modal.style.zIndex = '1000';

  const qrContainer = document.createElement('div');
  qrContainer.style.backgroundColor = 'white';
  qrContainer.style.padding = '1.5rem 3rem';
  qrContainer.style.width = '320px';
  qrContainer.style.borderRadius = '10px';
  qrContainer.style.display = 'flex';
  qrContainer.style.flexDirection = 'column';
  qrContainer.style.alignItems = 'center';
  qrContainer.style.position = 'relative';

  // 添加关闭按钮
  const closeButton = document.createElement('span');
  closeButton.textContent = '×';
  closeButton.style.position = 'absolute';
  closeButton.style.right = '10px';
  closeButton.style.top = '10px';
  closeButton.style.fontSize = '20px';
  closeButton.style.cursor = 'pointer';
  closeButton.onclick = () => document.body.removeChild(modal);
  qrContainer.appendChild(closeButton);

  // 添加标题
  const title = document.createElement('h2');
  title.textContent = getLocalizedMessage('scanQRCode');
  title.style.marginBottom = '20px';
  title.style.fontWeight = '600';
  title.style.fontSize = '0.875rem';
  qrContainer.appendChild(title);

  // 创建 QR 码容器
  const qrCodeElement = document.createElement('div');
  qrContainer.appendChild(qrCodeElement);

  // 添加 URL 显示
  const urlDisplay = document.createElement('div');
  urlDisplay.textContent = url;
  urlDisplay.style.marginTop = '20px';
  urlDisplay.style.wordBreak = 'break-all';
  urlDisplay.style.maxWidth = '300px';
  urlDisplay.style.textAlign = 'center';
  qrContainer.appendChild(urlDisplay);

  // 添加按钮容器
  const buttonContainer = document.createElement('div');
  buttonContainer.style.display = 'flex';
  buttonContainer.style.justifyContent = 'space-between';
  buttonContainer.style.width = '100%';
  buttonContainer.style.marginTop = '20px';

  // 添加复制按钮
  const copyButton = document.createElement('button');
  copyButton.textContent = getLocalizedMessage('copyLink');
  copyButton.onclick = () => {
    navigator.clipboard.writeText(url).then(() => {
      copyButton.textContent = getLocalizedMessage('copied');
      setTimeout(() => copyButton.textContent = getLocalizedMessage('copyLink'), 2000);
    });
  };

  // 添加下载按钮
  const downloadButton = document.createElement('button');
  downloadButton.textContent = getLocalizedMessage('download');
  downloadButton.onclick = () => {
    // 给 QRCode 生成一些时间
    setTimeout(() => {
      const canvas = qrCodeElement.querySelector('canvas');
      if (canvas) {
        const link = document.createElement('a');
        // 使用书签名称作为文件名，并添加 .png 扩展名
        const fileName = `${bookmarkName.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_qrcode.png`;
        link.download = fileName;
        link.href = canvas.toDataURL('image/png');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    }, 100); // 给予 100ms 的延迟，确保 QR 码已经生成
  };

  // 设置按钮样式和hover效果
  [copyButton, downloadButton].forEach(button => {
    button.style.padding = '5px 10px';
    button.style.border = 'none';
    button.style.borderRadius = '5px';
    button.style.cursor = 'pointer';
    button.style.backgroundColor = '#f0f0f0';
    button.style.color = '#333';
    button.style.transition = 'all 0.3s ease';

    // 添加hover效果
    button.addEventListener('mouseenter', () => {
      button.style.backgroundColor = '#e0e0e0';
      button.style.color = '#111827';
    });
    button.addEventListener('mouseleave', () => {
      button.style.backgroundColor = '#f0f0f0';
      button.style.color = '#717882';
    });
  });

  buttonContainer.appendChild(copyButton);
  buttonContainer.appendChild(downloadButton);
  qrContainer.appendChild(buttonContainer);

  modal.appendChild(qrContainer);
  document.body.appendChild(modal);

  // 使用 qrcode.js 库生成二维码
  new QRCode(qrCodeElement, {
    text: url,
    width: 200,
    height: 200
  });

  // 点击模态框外部关闭
  modal.addEventListener('click', function (event) {
    if (event.target === modal) {
      document.body.removeChild(modal);
    }
  });
}

// 编辑书签对话框函数
function openEditDialog(bookmark) {
  const bookmarkId = bookmark.id;
  const bookmarkTitle = bookmark.title;
  const bookmarkUrl = bookmark.url;

  document.getElementById('edit-name').value = bookmarkTitle;
  document.getElementById('edit-url').value = bookmarkUrl;

  const editDialog = document.getElementById('edit-dialog');
  editDialog.style.display = 'block';

  // 设置提交事件
  document.getElementById('edit-form').onsubmit = function (event) {
    event.preventDefault();
    const newTitle = document.getElementById('edit-name').value;
    const newUrl = document.getElementById('edit-url').value;
    chrome.bookmarks.update(bookmarkId, { title: newTitle, url: newUrl }, function () {
      editDialog.style.display = 'none';

      // 更新特定的书签卡片
      updateSpecificBookmarkCard(bookmarkId, newTitle, newUrl);
    });
  };

  // 添加取消按钮的事件监听
  document.querySelector('.cancel-button').addEventListener('click', function () {
    editDialog.style.display = 'none';
  });

  // 添加关闭按钮的事件监听
  document.querySelector('.close-button').addEventListener('click', function () {
    editDialog.style.display = 'none';
  });
}

function updateThemeIcon(isDark) {
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  if (!themeToggleBtn) return;

  themeToggleBtn.innerHTML = isDark ? ICONS.dark_mode : ICONS.light_mode;
}
import { replaceIconsWithSvg, getIconHtml } from './icons.js';

document.addEventListener('DOMContentLoaded', function () {
  // 应用保存的书签卡片高度设置
  chrome.storage.sync.get('bookmarkCardHeight', (result) => {
    if (result.bookmarkCardHeight) {
      // 创建或更新自定义样式
      let styleElement = document.getElementById('custom-card-height');
      if (!styleElement) {
        styleElement = document.createElement('style');
        styleElement.id = 'custom-card-height';
        document.head.appendChild(styleElement);
      }
      
      // 设置卡片高度
      styleElement.textContent = `
        .card {
          height: ${result.bookmarkCardHeight}px !important;
        }
      `;
    }
  });

  // 初始化手势导航，传入 updateBookmarksDisplay 函数
  initGestureNavigation(updateBookmarksDisplay);
   // 初始化功能提示
  featureTips.initAllTips();
  // 替换所有图标
  replaceIconsWithSvg();

  // 或者在动态创建元素时使用
  const button = document.createElement('button');
  button.innerHTML = getIconHtml('settings') + ' Settings';

  // 更新这部分代码
  updateSearchEngineIcon(defaultSearchEngine);

  const searchEngineIcon = document.getElementById('search-engine-icon');
  if (searchEngineIcon && searchEngineIcon.src === '') {      
    searchEngineIcon.src = '../images/placeholder-icon.svg';
  }
});

function getLocalizedMessage(messageName) {
  const message = chrome.i18n.getMessage(messageName);
  return message || messageName;
}

// Define the context menu creation function
function createContextMenu() {
  console.log('Creating context menu');
  
  // 移除任何已存在的上下文菜单
  const existingMenu = document.querySelector('.custom-context-menu');
  if (existingMenu) {
    existingMenu.remove();
  }

  const menu = document.createElement('div');
  menu.className = 'custom-context-menu';
  document.body.appendChild(menu);

  const menuItems = [
    { text: getLocalizedMessage('openInNewTab'), icon: 'open_in_new', action: () => currentBookmark && window.open(currentBookmark.url, '_blank') },
    { text: getLocalizedMessage('openInNewWindow'), icon: 'launch', action: () => currentBookmark && openInNewWindow(currentBookmark.url) },
    { text: getLocalizedMessage('openInIncognito'), icon: 'visibility_off', action: () => currentBookmark && openInIncognito(currentBookmark.url) },
    { text: getLocalizedMessage('editQuickLink'), icon: 'edit', action: () => currentBookmark && openEditDialog(currentBookmark) },
    // [书签移动增强] 右键"移动到指定文件夹"
    {
      text: getLocalizedMessage('moveToFolder'),
      icon: 'drive_file_move',
      className: 'tm-menu-item-move',
      action: () => {
        if (!currentBookmark || currentBookmark.type === 'quickLink') return;
        openMoveToFolderDialog(currentBookmark);
      }
    },
    // [v1.257] 右键书签 → 添加到「推荐网站」（默认排到第一个位置）
    {
      text: getLocalizedMessage('addToQuickLinks'),
      icon: 'add_circle',
      className: 'tm-menu-item-add-quicklink',
      action: () => {
        if (!currentBookmark || !currentBookmark.url) return;
        if (typeof window.tmAddQuickLink === 'function') {
          window.tmAddQuickLink(currentBookmark.title || '', currentBookmark.url);
        }
      }
    },
    { 
      text: getLocalizedMessage('deleteQuickLink'), 
      icon: 'delete', 
      action: () => {
        console.log('Delete action triggered. Current item:', currentBookmark);
        
        if (!currentBookmark) {
          console.error('No item selected for deletion');
          return;
        }

        itemToDelete = {
          type: currentBookmark.type,
          data: {
            id: currentBookmark.id,
            title: currentBookmark.title,
            url: currentBookmark.url
          }
        };
        
        console.log('Set itemToDelete:', itemToDelete);
        
        const message = itemToDelete.type === 'quickLink' 
          ? chrome.i18n.getMessage("confirmDeleteQuickLink", [`<strong>${itemToDelete.data.title}</strong>`])
          : chrome.i18n.getMessage("confirmDeleteBookmark", [`<strong>${itemToDelete.data.title}</strong>`]);
        
        showConfirmDialog(message, () => {
          if (itemToDelete && itemToDelete.data) {
            if (itemToDelete.type === 'quickLink') {
              deleteQuickLink(itemToDelete.data);
            } else {
              deleteBookmark(itemToDelete.data.id, itemToDelete.data.title);
            }
          }
        });
      }
    },
    { text: getLocalizedMessage('copyLink'), icon: 'content_copy', action: () => currentBookmark && Utilities.copyBookmarkLink(currentBookmark) },
    { text: getLocalizedMessage('createQRCode'), icon: 'qr_code', action: () => currentBookmark && createQRCode(currentBookmark.url, currentBookmark.title) }
  ];

  menuItems.forEach((item, index) => {
    // 在特定位置添加分隔线
    if (index === 3 || index === 6) {
      const divider = document.createElement('div');
      divider.className = 'custom-context-menu-divider';
      menu.appendChild(divider);
    }
    
    const menuItem = document.createElement('div');
    menuItem.className = 'custom-context-menu-item';
    if (item.className) {
      menuItem.classList.add(item.className);
    }
    
    const icon = document.createElement('span');
    icon.className = 'material-icons';
    icon.innerHTML = ICONS[item.icon] || ICONS.folder;
    icon.style.marginRight = '8px';
    icon.style.fontSize = '18px';
    
    const text = document.createElement('span');
    text.textContent = item.text;

    menuItem.appendChild(icon);
    menuItem.appendChild(text);

    menuItem.addEventListener('click', () => {
      if (typeof item.action === 'function') {
        item.action();
      }
      menu.style.display = 'none';
    });

    menu.appendChild(menuItem);
  });

  return menu;
}

// 在文件顶部添加这个函数
function applyBackgroundColor() {
    const savedBg = localStorage.getItem('selectedBackground');
    if (savedBg) {
        const useDefaultBackground = localStorage.getItem('useDefaultBackground');
        
        if (useDefaultBackground !== 'true') {
            document.querySelectorAll('.settings-bg-option').forEach(option => {
                option.classList.remove('active');
            });
            return;
        }
        
        document.documentElement.className = savedBg;
        
        // 使用 WelcomeManager 更新欢迎消息颜色
        const welcomeElement = document.getElementById('welcome-message');
        if (welcomeElement && window.WelcomeManager) {
            window.WelcomeManager.adjustTextColor(welcomeElement);
        }
    }
}

// 立即调用这个函数
applyBackgroundColor();

// 添加颜色缓存管理器
const ColorCache = {
  data: new Map(),
  maxSize: 2000, // 最多缓存500个书签的颜色
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7天过期
  storageKey: 'bookmark-colors-v2', // 新的存储键，避免与旧数据冲突

  // 初始化缓存
  init() {
    try {
      // 从 localStorage 加载缓存数据
      const cached = localStorage.getItem(this.storageKey);
      if (cached) {
        const parsedData = JSON.parse(cached);
        Object.entries(parsedData).forEach(([key, value]) => {
          if (Date.now() - value.timestamp < this.maxAge) {
            this.data.set(key, value);
          }
        });
      }
    } catch (error) {
      console.error('Error initializing color cache:', error);
      this.clear();
    }
  },

  // 获取颜色
  get(bookmarkId, url) {
    const cached = this.data.get(bookmarkId);
    if (!cached) return null;

    // 检查URL是否变化和过期时间
    if (cached.url !== url || Date.now() - cached.timestamp > this.maxAge) {
      this.data.delete(bookmarkId);
      return null;
    }

    return cached.colors;
  },

  // 设置颜色
  set(bookmarkId, url, colors) {
    // 如果缓存即将超出限制，清理旧数据
    if (this.data.size >= this.maxSize) {
      this.cleanup();
    }

    this.data.set(bookmarkId, {
      colors,
      url,
      timestamp: Date.now()
    });

    // 异步保存到 localStorage
    this.scheduleSave();
  },

  // 清理过期和多余的缓存
  cleanup() {
    const now = Date.now();
    const entries = Array.from(this.data.entries());

    // 删除过期项
    entries.forEach(([key, value]) => {
      if (now - value.timestamp > this.maxAge) {
        this.data.delete(key);
      }
    });

    // 如果仍然超出限制，删除最旧的项
    if (this.data.size >= this.maxSize) {
      const sortedEntries = Array.from(this.data.entries())
        .sort((a, b) => a[1].timestamp - b[1].timestamp);

      const deleteCount = Math.floor(this.data.size * 0.2);
      sortedEntries.slice(0, deleteCount).forEach(([key]) => {
        this.data.delete(key);
      });
    }
  },

  // 清除所有缓存
  clear() {
    this.data.clear();
    localStorage.removeItem(this.storageKey);
  },

  // 使用防抖保存到 localStorage
  scheduleSave: _.debounce(function () {
    try {
      const dataToSave = Object.fromEntries(this.data);
      localStorage.setItem(this.storageKey, JSON.stringify(dataToSave));
    } catch (error) {
      // 如果存储失败（比如超出配额），清理一半的缓存后重试
      const entries = Array.from(this.data.entries());
      entries.slice(0, Math.floor(entries.length / 2)).forEach(([key]) => {
        this.data.delete(key);
      });
      this.scheduleSave();
    }
  }, 1000)
};



// 页面加载时更新图标
document.addEventListener('DOMContentLoaded', () => {
  const defaultEngine = SearchEngineManager.getDefaultEngine();
  if (defaultEngine) {
    updateSearchEngineIcon(defaultEngine);
  }
});

// 同样，将这个函数也移到全作用域
function setDefaultIcon(iconElement) {
  iconElement.src = '../images/default-search-icon.png';
  iconElement.alt = 'Default Search Engine';
}

// 1. 首先定义全局变量
let bookmarksList;
let itemHeight = 120;
let bufferSize = 5;
let visibleItems;
let allBookmarks = [];
let renderTimeout = null;
let scrollHandler = null;
let resizeObserver = null;

// 2. 定义主要的虚拟滚动函数
function initVirtualScroll() {
  bookmarksList = document.getElementById('bookmarks-list');
  if (!bookmarksList) return;
  
  visibleItems = Math.ceil(window.innerHeight / itemHeight) + 2 * bufferSize;

  // 渲染函数
  function renderVisibleBookmarks() {
    if (!bookmarksList) return;
    // ... 保持原有的 renderVisibleBookmarks 实现 ...
  }

  // 滚动处理函数
  const handleScroll = _.throttle(() => {
    if (renderTimeout) {
      cancelAnimationFrame(renderTimeout);
    }
    renderTimeout = requestAnimationFrame(renderVisibleBookmarks);
  }, 16);

  // 窗口大小变化处理函数
  function handleResize() {
    const newVisibleItems = Math.ceil(window.innerHeight / itemHeight) + 2 * bufferSize;
    if (newVisibleItems !== visibleItems) {
      visibleItems = newVisibleItems;
      renderVisibleBookmarks();
    }
  }

  // 清理函数
  function cleanup() {
    if (scrollHandler) {
      bookmarksList.removeEventListener('scroll', scrollHandler);
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
    }
    if (renderTimeout) {
      cancelAnimationFrame(renderTimeout);
    }
    allBookmarks = [];
  }

  // 初始化事件监听
  function initializeListeners() {
    cleanup(); // 清理旧的监听器

    scrollHandler = handleScroll;
    bookmarksList.addEventListener('scroll', scrollHandler, { passive: true });

    // 确保 handleResize 在正确的作用域内
    const boundHandleResize = handleResize.bind(this);
    resizeObserver = new ResizeObserver(_.debounce(boundHandleResize, 100));
    resizeObserver.observe(bookmarksList);
  }

  // 更新书签显示
  window.updateBookmarksDisplay = function(parentId, movedItemId, newIndex) {
    return new Promise((resolve, reject) => {
      chrome.bookmarks.getChildren(parentId, (bookmarks) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }

        cleanup();
        allBookmarks = bookmarks;
        
        updateContainerHeight();
        updateFolderName(parentId);
        renderVisibleBookmarks();
        
        bookmarksList.dataset.parentId = parentId;
        initializeListeners();
        
        resolve();
      });
    });
  };

  // 初始化
  initializeListeners();
}

// 3. 合并 DOMContentLoaded 事件监听器
document.addEventListener('DOMContentLoaded', function() {
  // 初始化虚拟滚动
  initVirtualScroll();
  
  // 初始化滚动指示器
  initScrollIndicator();
  
  // 其他初始化代码...
  startPeriodicSync();
  setupSpecialLinks();
  console.log('[Init] Starting initialization...');

  // 只调用一次搜索引擎初始化
  createSearchEngineDropdown();
  initializeSearchEngineDialog();

 

  // 加载保存的背景颜色
  const savedBg = localStorage.getItem('selectedBackground');
  const useDefaultBackground = localStorage.getItem('useDefaultBackground');
  const hasWallpaper = localStorage.getItem('originalWallpaper');

  console.log('[Background] Initial load state:', {
    savedBg,
    useDefaultBackground,
    hasWallpaper
  });

  // 清除所有选项的 active 状态
  document.querySelectorAll('.settings-bg-option').forEach(opt => {
    opt.classList.remove('active');
  });

  if (savedBg) {
    if (useDefaultBackground === 'true') {
      console.log('[Background] Activating saved background color:', savedBg);
      document.documentElement.className = savedBg;
      const activeOption = document.querySelector(`[data-bg="${savedBg}"]`);
      if (activeOption) {
        activeOption.classList.add('active');
      }
    } else if (hasWallpaper) {
      console.log('[Background] Wallpaper is active, keeping background options unselected');
    }
  } else {
    console.log('[Background] No saved background, checking wallpaper state');
    if (!hasWallpaper && useDefaultBackground !== 'false') {
      console.log('[Background] No wallpaper, using default background');
      document.documentElement.className = 'gradient-background-7';
      const defaultOption = document.querySelector('[data-bg="gradient-background-7"]');
      if (defaultOption) {
        defaultOption.classList.add('active');
      }
    } else {
      console.log('[Background] Wallpaper exists, skipping default background');
      document.documentElement.className = '';
    }
  }

  // 如果有壁纸，激活对应的壁纸选项
  if (hasWallpaper) {
    const wallpaperOption = document.querySelector(`.wallpaper-option[data-wallpaper-url="${hasWallpaper}"]`);
    if (wallpaperOption) {
      console.log('[Background] Activating wallpaper option');
      wallpaperOption.classList.add('active');
    }
  }

  // 背景选项点击事件
  const bgOptions = document.querySelectorAll('.settings-bg-option');
  bgOptions.forEach(option => {
    option.addEventListener('click', function() {
      const bgClass = this.getAttribute('data-bg');
      console.log('[Background] Color option clicked:', {
        bgClass,
        previousBackground: document.documentElement.className,
        previousWallpaper: localStorage.getItem('originalWallpaper')
      });

      // 移除所有背景选项的 active 状态
      bgOptions.forEach(opt => {
        opt.classList.remove('active');
        console.log('[Background] Removing active state from:', opt.getAttribute('data-bg'));
      });
      
      // 添加当前选项的 active 状态
      this.classList.add('active');
      console.log('[Background] Setting active state for:', bgClass);
      
      document.documentElement.className = bgClass;
      localStorage.setItem('selectedBackground', bgClass);
      localStorage.setItem('useDefaultBackground', 'true');
      
      // 清除壁纸相关的状态
      document.querySelectorAll('.wallpaper-option').forEach(opt => {
        opt.classList.remove('active');
      });

      // 清除壁纸
      const mainElement = document.querySelector('main');
      if (mainElement) {
        mainElement.style.backgroundImage = 'none';
        document.body.style.backgroundImage = 'none';
        console.log('[Background] Cleared wallpaper');
      }
      localStorage.removeItem('originalWallpaper');

      // 使用 WelcomeManager 更新欢迎消息颜色
      const welcomeElement = document.getElementById('welcome-message');
      if (welcomeElement && window.WelcomeManager) {
        window.WelcomeManager.adjustTextColor(welcomeElement);
      }
    });
  });

  // 监听主题变化
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.attributeName === 'class') {
        // 当背景类发生变化时，调整文字颜色
        requestAnimationFrame(() => {
          const welcomeElement = document.getElementById('welcome-message');
          if (welcomeElement && window.WelcomeManager) {
            window.WelcomeManager.adjustTextColor(welcomeElement);
          }
        });
      }
    });
  });

  // 开始观察 documentElement 的 class 变化
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class']
  });

  // 初始化快捷链接显示状态
  chrome.storage.sync.get(['enableQuickLinks'], function(result) {
    const quickLinksWrapper = document.querySelector('.quick-links-wrapper');
    if (quickLinksWrapper) {
      quickLinksWrapper.style.display = result.enableQuickLinks !== false ? 'flex' : 'none';
    }
  });

  // 检测是否在 Side Panel 中运行
  const isSidePanel = window.location.search.includes('context=side_panel') || 
                     window.location.hash.includes('context=side_panel');
  
  if (isSidePanel) {
    document.body.classList.add('is-sidepanel');
    
    // 直接隐藏页脚 - 使用更直接的方法
    const footer = document.querySelector('footer');
    if (footer) {
      footer.style.display = 'none';
      footer.setAttribute('data-sidepanel-hidden', 'true'); // 添加标记以便于调试
    }
    
    // 隐藏一些在 Side Panel 中不需要的元素
    const elementsToHide = [
      '.theme-toggle',
      '#toggle-sidebar',
      '.links-icons',
      '.settings-icon'
    ];
    
    elementsToHide.forEach(selector => {
      const element = document.querySelector(selector);
      if (element) {
        element.style.display = 'none';
      }
    });
    
    // 调整布局和尺寸
    const sidebarContainer = document.getElementById('sidebar-container');
    if (sidebarContainer) {
      sidebarContainer.classList.add('is-sidepanel');
      // 在 Side Panel 中默认展开侧边栏
      sidebarContainer.classList.remove('collapsed');
    }

    // 调整主容器样式
    const mainContainer = document.querySelector('main');
    if (mainContainer) {
      mainContainer.style.padding = '1rem';
    }

    // 确保搜索框的动态高度调整功能正常工作
    const searchInput = document.querySelector('.search-input');
    if (searchInput) {
      // 重新初始化搜索框高度
      adjustTextareaHeight();
      
      // 确保输入事件监听器正常工作
      searchInput.addEventListener('input', adjustTextareaHeight);
    }
    
    // 调整默认文件夹切换区域的位置
    const defaultFoldersTabs = document.querySelector('.default-folders-tabs');
    if (defaultFoldersTabs) {
      defaultFoldersTabs.style.bottom = '20px'; // 由于页脚被隐藏，调整底部距离
    }
    
    // 添加一个延迟检查，确保页脚真的被隐藏了
    setTimeout(() => {
      const footerCheck = document.querySelector('footer');
      if (footerCheck && footerCheck.style.display !== 'none') {
        console.log('Footer still visible, forcing hide');
        footerCheck.style.display = 'none !important';
        document.body.classList.add('force-hide-footer');
      }
    }, 500);
    
    // 隐藏欢迎语
    const welcomeMessage = document.getElementById('welcome-message');
    const welcomeContainer = document.querySelector('.welcome-search-container');
    
    if (welcomeMessage) {
      welcomeMessage.style.display = 'none';
    }
    
    if (welcomeContainer) {
      welcomeContainer.style.display = 'none';
    }
    
    // 调整搜索容器位置
    const searchContainer = document.querySelector('.search-container');
    if (searchContainer) {
      searchContainer.style.marginTop = '0.5rem';
      searchContainer.style.marginBottom = '1rem';
    }
  }

  // 应用保存的书签宽度设置
  chrome.storage.sync.get(['bookmarkWidth'], (result) => {
    const savedWidth = result.bookmarkWidth || 190;
    const bookmarksList = document.getElementById('bookmarks-list');
    if (bookmarksList) {
      bookmarksList.style.gridTemplateColumns = `repeat(auto-fill, minmax(${savedWidth}px, 1fr))`;
    }
  });

  // 应用保存的书签容器宽度设置
  chrome.storage.sync.get(['bookmarkContainerWidth'], (result) => {
    const savedWidth = result.bookmarkContainerWidth || 85; // 默认85%
    const bookmarksContainer = document.querySelector('.bookmarks-container');
    if (bookmarksContainer) {
      bookmarksContainer.style.width = `${savedWidth}%`;
    }
  });

  // 应用保存的界面元素显示设置
  chrome.storage.sync.get(
    [
      'showSearchBox', 
      'showWelcomeMessage', 
      'showFooter',
      'showHistoryLink',
      'showDownloadsLink',
      'showPasswordsLink',
      'showExtensionsLink'
    ], 
    (result) => {
      // 应用搜索框显示设置 - 修改为默认隐藏
      const searchContainer = document.querySelector('.search-container');
      if (searchContainer) {
        searchContainer.style.display = result.showSearchBox === true ? '' : 'none';
      }
      
      // 应用欢迎语显示设置
      const welcomeMessage = document.getElementById('welcome-message');
      if (welcomeMessage) {
        // 先移除初始的 visibility: hidden
        welcomeMessage.style.visibility = 'visible';
        // 然后根据设置决定是否显示
        welcomeMessage.style.display = result.showWelcomeMessage !== false ? '' : 'none';
      }
      
      // 应用页脚显示设置
      const footer = document.querySelector('footer');
      if (footer) {
        footer.style.display = result.showFooter !== false ? '' : 'none';
      }
      
      // 应用快捷链接图标显示设置
      const toggleElementVisibility = (selector, isVisible) => {
        const element = document.querySelector(selector);
        if (element) {
          element.style.display = isVisible ? '' : 'none';
        }
      };
      
      toggleElementVisibility('#history-link', result.showHistoryLink !== false);
      toggleElementVisibility('#downloads-link', result.showDownloadsLink !== false);
      toggleElementVisibility('#passwords-link', result.showPasswordsLink !== false);
      toggleElementVisibility('#extensions-link', result.showExtensionsLink !== false);
      
      // 检查是否所有链接都被隐藏
      const linksContainer = document.querySelector('.links-icons');
      if (linksContainer) {
        const allLinksHidden = 
          result.showHistoryLink === false && 
          result.showDownloadsLink === false && 
          result.showPasswordsLink === false && 
          result.showExtensionsLink === false;
        
        linksContainer.style.display = allLinksHidden ? 'none' : '';
      }
    }
  );
});

// 修改书签缓存对象的定义
const bookmarksCache = {
  data: new Map(),
  maxSize: 100, // 最大缓存条目数
  maxAge: 5 * 60 * 1000, // 5分钟缓存

  set(parentId, bookmarks) {
    // 如果缓存即将超出限制，清理最旧的数据
    if (this.data.size >= this.maxSize) {
      this.cleanup();
    }

    this.data.set(parentId, {
      timestamp: Date.now(),
      bookmarks: bookmarks
    });
  },

  get(parentId) {
    const cached = this.data.get(parentId);
    if (!cached) return null;

    if (Date.now() - cached.timestamp > this.maxAge) {
      this.data.delete(parentId);
      return null;
    }

    return cached;
  },

  // 添加 delete 方法
  delete(parentId) {
    return this.data.delete(parentId);
  },

  // 添加清除方法
  clear() {
    this.data.clear();
  },

  // 清理过期和最少使用缓存
  cleanup() {
    const now = Date.now();
    const entries = Array.from(this.data.entries());

    // 按最后访问时间排序
    entries.sort((a, b) => a[1].timestamp - b[1].timestamp);

    // 删除最旧的 20% 缓存
    const deleteCount = Math.floor(entries.length * 0.2);
    entries.slice(0, deleteCount).forEach(([key]) => {
      this.data.delete(key);
    });
  }
};

function updateBookmarkCards() {
  const bookmarksList = document.getElementById('bookmarks-list');
  const defaultBookmarkId = localStorage.getItem('defaultBookmarkId');
  const parentId = defaultBookmarkId || bookmarksList.dataset.parentId || '1';

  chrome.bookmarks.getChildren(parentId, function (bookmarks) {
    displayBookmarks({ id: parentId, children: bookmarks });

    // 在显示书签后更新默认书签指示器
    updateDefaultBookmarkIndicator();
    updateSidebarDefaultBookmarkIndicator();

    // 更新 bookmarks-list 的 data-parent-id
    bookmarksList.dataset.parentId = parentId;
  });
}

document.addEventListener('DOMContentLoaded', function () {
  // Create context menu immediately when the document loads
  contextMenu = createContextMenu();
  
  const searchEngineIcon = document.getElementById('search-engine-icon');
  const defaultSearchEngine = localStorage.getItem('selectedSearchEngine') || 'google';
  console.log('[Init] Default search engine:', localStorage.getItem('selectedSearchEngine'));
  let deletedBookmark = null;
  let deletedCategory = null; // 添加这行
  let deleteTimeout = null;
  let bookmarkTreeNodes = []; // 定义全局变量
  // 调用 updateBookmarkCards
  updateBookmarkCards();
  
  updateSearchEngineIcon(defaultSearchEngine);

  if (searchEngineIcon.src === '') {      
    searchEngineIcon.src = '../images/placeholder-icon.svg';
  }
  setTimeout(() => {
    updateSearchEngineIcon(defaultSearchEngine);
  }, 0);

  // 修改 updateSearchEngineIcon 函数
  function updateSearchEngineIcon(engineName) {
    setSearchEngineIcon(engineName);
  }

  // 更新侧边栏默认书签指示器和选中状态
  updateSidebarDefaultBookmarkIndicator();

  // ... 其他代码 ...

  


  
  // 优化后的更新显示函数
  async function updateBookmarksDisplay(parentId) {
    const bookmarksContainer = document.querySelector('.bookmarks-container');
    
    // 添加加载状态
    bookmarksContainer.classList.add('loading');
    
    try {
      const cached = bookmarksCache.get(parentId);
      
      if (cached && !movedItemId) {
        // 使用缓存数据进行分页显示
        renderBookmarksPage(cached, 0);
        return;
      }

      chrome.bookmarks.getChildren(parentId, (bookmarks) => {
        if (chrome.runtime.lastError) {
          throw chrome.runtime.lastError;
        }
        
        // 缓存新数据
        bookmarksCache.set(parentId, bookmarks);
        
        // 初始渲染第一页
        renderBookmarksPage({ bookmarks, totalCount: bookmarks.length }, 0);
      });
    } finally {
      // 移除加载状态
      bookmarksContainer.classList.remove('loading');
    }
  }

  // 分页渲染函数
  function renderBookmarksPage(cachedData, pageIndex, pageSize = 100) {
    const startIndex = pageIndex * pageSize;
    const endIndex = Math.min(startIndex + pageSize, cachedData.totalCount);
    
    const bookmarksList = document.getElementById('bookmarks-list');
    const bookmarksContainer = document.querySelector('.bookmarks-container');
    
    // 使用 DocumentFragment 优化 DOM 操作
    const fragment = document.createDocumentFragment();
    
    // 获取当前页的书签
    const pageBookmarks = cachedData.bookmarks.slice(startIndex, endIndex);
    
    // 渲染书签
    pageBookmarks.forEach((bookmark, index) => {
      const bookmarkElement = bookmark.url ? 
        createBookmarkCard(bookmark, startIndex + index) : 
        createFolderCard(bookmark, startIndex + index);
      fragment.appendChild(bookmarkElement);
    });
    
    // 更新 DOM
    bookmarksList.innerHTML = '';
    bookmarksList.appendChild(fragment);
    
    // 更新分页信息
    updatePagination(pageIndex, Math.ceil(cachedData.totalCount / pageSize));
  }

  // 添加分页控制
  function updatePagination(currentPage, totalPages) {
    // 实现分页控制UI
    // ...
  }

  // 化书顺序步
  function syncBookmarkOrder(parentId) {
    const cached = bookmarksCache.get(parentId);
    if (!cached) return;
    
    chrome.bookmarks.getChildren(parentId, (bookmarks) => {
      const chromeOrder = bookmarks.map(b => b.id);
      const cachedOrder = cached.bookmarks.map(b => b.id);
      
      if (JSON.stringify(chromeOrder) !== JSON.stringify(cachedOrder)) {
        // 更新缓存
        bookmarksCache.set(parentId, bookmarks);
        
        // 重新渲染当前页
        renderBookmarksPage({ bookmarks, totalCount: bookmarks.length }, 0);
      }
    });
  }

  // 修改右键菜单事件监听器
  document.addEventListener('contextmenu', async function (event) {
    const targetFolder = event.target.closest('.bookmark-folder');
    
    if (targetFolder) {
      event.preventDefault();
      event.stopPropagation(); // 阻止事件冒泡
      
      // 确保文件夹上下文菜单存在
      if (!bookmarkFolderContextMenu) {
        bookmarkFolderContextMenu = createBookmarkFolderContextMenu();
      }

      if (!bookmarkFolderContextMenu) {
        console.error('Failed to create bookmark folder context menu');
        return;
      }

      // 更新当前文件夹
      const oldFolder = currentBookmarkFolder;
      currentBookmarkFolder = targetFolder;
      
      // 重新创建菜单项
      await createMenuItems(bookmarkFolderContextMenu);
      
      // 先显示菜单但设为不可见，以便获取其尺寸
      bookmarkFolderContextMenu.style.display = 'block';
      bookmarkFolderContextMenu.style.visibility = 'hidden';
      bookmarkFolderContextMenu.style.left = '0';
      bookmarkFolderContextMenu.style.top = '0';
      
      // 获取视窗尺寸
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      
      // 等待一下以确保菜单已渲染
      setTimeout(() => {
        const menuRect = bookmarkFolderContextMenu.getBoundingClientRect();
        
        // 计算最佳位置
        let left = event.clientX;
        let top = event.clientY;
        
        // 检查右侧空间
        if (left + menuRect.width > viewportWidth) {
          // 如果右侧空间不足，尝试将菜单放在点击位置的左侧
          left = Math.max(5, left - menuRect.width);
        }
        
        // 检查底部空间
        if (top + menuRect.height > viewportHeight) {
          // 如果底部空间不足，尝试将菜单放在点击位置的上方
          top = Math.max(5, viewportHeight - menuRect.height - 5);
        }
        
        // 应用计算后的位置
        bookmarkFolderContextMenu.style.left = `${left}px`;
        bookmarkFolderContextMenu.style.top = `${top}px`;
        
        // 使菜单可见
        bookmarkFolderContextMenu.style.visibility = 'visible';
      }, 0);

      // 隐藏其他上下文菜单
      if (contextMenu) {
        contextMenu.style.display = 'none';
      }
    }
  });

  // 修改文档点击事件，确保正确关闭菜单
  document.addEventListener('click', function(event) {
    // 如果点击的不是菜单本身，则关闭菜单
    if (bookmarkFolderContextMenu && 
        !bookmarkFolderContextMenu.contains(event.target) && 
        !event.target.closest('.bookmark-folder')) {
      bookmarkFolderContextMenu.style.display = 'none';
      currentBookmarkFolder = null; // 重置当前文件夹
    }
  });

  // 为菜单本身添加点击事件处理
  if (bookmarkFolderContextMenu) {
    bookmarkFolderContextMenu.addEventListener('click', function(event) {
      event.stopPropagation(); // 阻止事件冒泡到文档
    });
  }

  // 在点击其他地方时重置状态
  document.addEventListener('click', function () {
    // 延迟处理点击事件，让菜单项的点击事件先执行
    setTimeout(() => {
    if (contextMenu) {
      contextMenu.style.display = 'none';
        currentBookmark = null;
      }
      
      if (bookmarkFolderContextMenu) {
        bookmarkFolderContextMenu.style.display = 'none';
        currentBookmarkFolder = null;
      }
    }, 200);
  });
});

function showMovingFeedback(element) {
  element.style.opacity = '0.5';
}

function hideMovingFeedback(element) {
  element.style.opacity = '1';
}

function showSuccessFeedback(element) {
  element.style.backgroundColor = '#e6ffe6';
  setTimeout(() => {
    element.style.backgroundColor = '';
  }, 1000);
}

function showErrorFeedback(element) {
  element.style.backgroundColor = '#ffe6e6';
  setTimeout(() => {
    element.style.backgroundColor = '';
  }, 1000);
}

function openCategory(category) {
  if (category && category.classList.contains('folder-item')) {
    document.querySelectorAll('#categories-list li').forEach(function (item) {
      item.classList.remove('bg-emerald-500');
    });
    category.classList.add('bg-emerald-500');

    if (category.dataset.id) {
      updateBookmarksDisplay(category.dataset.id);
    }
  }
}

// 移除所有 defaultBookmarkId 相关的代码
// 修改 waitForFirstCategory 函数
async function waitForFirstCategory(attemptsLeft = 5) {
  try {
    // 1. 先隐藏书签列表，避免闪烁
    const bookmarksList = document.getElementById('bookmarks-list');
    const bookmarksContainer = document.querySelector('.bookmarks-container');
    if (bookmarksList && bookmarksContainer) {
      bookmarksContainer.style.opacity = '0';
      bookmarksContainer.style.transition = 'opacity 0.3s ease';
    }

    // 2. 尝试获取上次访问的文件夹
    const { lastViewedFolder } = await chrome.storage.local.get('lastViewedFolder');
    
    if (lastViewedFolder) {
      try {
        const results = await chrome.bookmarks.get(lastViewedFolder);
        if (results && results.length > 0) {
          await updateBookmarksDisplay(lastViewedFolder);
          updateFolderName(lastViewedFolder);
          selectSidebarFolder(lastViewedFolder);
          // 显示内容
          bookmarksContainer.style.opacity = '1';
          return;
        }
      } catch (error) {
        console.log('Last viewed folder no longer exists:', error);
      }
    }

    // 3. 尝试使用用户设置的默认文件夹
    const { defaultFolders } = await chrome.storage.sync.get('defaultFolders');
    if (defaultFolders?.items?.length > 0) {
      const defaultFolderId = defaultFolders.items[0].id;
      try {
        const results = await chrome.bookmarks.get(defaultFolderId);
        if (results && results.length > 0) {
          await updateBookmarksDisplay(defaultFolderId);
          updateFolderName(defaultFolderId);
          selectSidebarFolder(defaultFolderId);
          // 显示内容
          bookmarksContainer.style.opacity = '1';
          return;
        }
      } catch (error) {
        console.log('Default folder no longer exists:', error);
      }
    }

    // 4. 兜底方案：使用书签栏根目录
    await updateBookmarksDisplay('1');
    updateFolderName('1');
    selectSidebarFolder('1');
    // 显示内容
    bookmarksContainer.style.opacity = '1';

  } catch (error) {
    console.error('Error in waitForFirstCategory:', error);
    if (attemptsLeft > 0) {
      setTimeout(() => waitForFirstCategory(attemptsLeft - 1), 1000);
    } else {
      // 重试次数用完，使用根目录
      await updateBookmarksDisplay('1');
      updateFolderName('1');
      selectSidebarFolder('1');
      // 显示内容
      const bookmarksContainer = document.querySelector('.bookmarks-container');
      if (bookmarksContainer) {
        bookmarksContainer.style.opacity = '1';
      }
    }
  }
}

// 修改 initDefaultFoldersTabs 函数
async function initDefaultFoldersTabs() {
  const tabsContainer = document.querySelector('.tabs-container');
  const defaultFoldersTabs = document.querySelector('.default-folders-tabs');
  
  if (!tabsContainer || !defaultFoldersTabs) {
    console.error('Tabs container not found');
    return;
  }

  // 获取默认文件夹列表
  const data = await chrome.storage.sync.get(['defaultFolders', 'lastViewedFolder']);
  let defaultFolders = data.defaultFolders?.items || [];
  const lastViewedFolder = data.lastViewedFolder;
  
  // 确保文件夹按 order 排序
  defaultFolders = defaultFolders.sort((a, b) => a.order - b.order);
  
  console.log('Initializing default folders tabs:', defaultFolders);

  // 清空现有标签
  tabsContainer.innerHTML = '';

  // 创建标签
  for (const folder of defaultFolders) {
    const tab = document.createElement('div');
    tab.className = 'folder-tab';
    tab.dataset.folderId = folder.id;
    tab.dataset.order = folder.order;
    tab.dataset.name = folder.name;
    tab.addEventListener('click', () => switchToFolder(folder.id));
    tabsContainer.appendChild(tab);
  }

  // 只调用一次更新书签树
  chrome.bookmarks.getTree(function (nodes) {
    bookmarkTreeNodes = nodes;
    displayBookmarkCategories(bookmarkTreeNodes[0].children, 0, null, '1');
  });

  // 如果有默认文件夹，激活第一个或上次访问的文件夹
  if (defaultFolders.length > 0) {
    let folderToActivate;
    
    // 检查上次访问的文件夹是否在默认文件夹列表中
    if (lastViewedFolder && defaultFolders.some(f => f.id === lastViewedFolder)) {
      folderToActivate = lastViewedFolder;
    } else {
      // 否则使用第一个默认文件夹
      folderToActivate = defaultFolders[0].id;
    }

    // 激活选中的文件夹
    const activeTab = document.querySelector(`.folder-tab[data-folder-id="${folderToActivate}"]`);
    if (activeTab) {
      activeTab.classList.add('active');
      activeTab.style.transform = 'scale(1.2)';
    }

    // 切换到选中的文件夹
    await switchToFolder(folderToActivate);
  } else {
    // 当没有默认文件夹时，切换到根文件夹或其他指定文件夹
    await switchToFolder('1'); // '1' 是根文件夹的 ID
  }

  // 重新初始化滚轮切换功能
  initWheelSwitching();

  // 更新显示状态
  updateDefaultFoldersTabsVisibility();

  return defaultFolders;
}

// 修改滚轮切换功能的实现
function initWheelSwitching() {
  const main = document.querySelector('main');
  if (!main) return;

  let wheelTimeout;
  let isProcessing = false;
  let wheelEventListener = null;
  let isEnabled = false; // 默认禁用
  
  // 创建滚轮事件处理函数
  const wheelHandler = async (event) => {
    // 如果功能被禁用，直接返回
    if (!isEnabled) return;
    
    // 检查是否在搜索相关元素内滚动
    if (event.target.closest('#bookmarks-list') || 
        event.target.closest('.search-form') || 
        event.target.closest('.search-suggestions') ||
        event.target.closest('.search-suggestions-wrapper')) {
      return;
    }

    // 防止重复触发
    if (isProcessing) return;

    // 防抖处理
    clearTimeout(wheelTimeout);
    wheelTimeout = setTimeout(async () => {
      isProcessing = true;

      try {
        const data = await chrome.storage.sync.get('defaultFolders');
        const defaultFolders = data.defaultFolders?.items || [];
        if (defaultFolders.length <= 1) {
          isProcessing = false;
          return;
        }

        // 获取当前激活的标签
        const activeTab = document.querySelector('.folder-tab.active');
        if (!activeTab) {
          isProcessing = false;
          return;
        }

        const currentOrder = parseInt(activeTab.dataset.order);
        let nextOrder;

        // 根据滚动方向决定下一个标签
        if (event.deltaY > 0) { // 向下滚动
          nextOrder = currentOrder + 1;
          if (nextOrder >= defaultFolders.length) {
            nextOrder = 0;
          }
        } else { // 向上滚动
          nextOrder = currentOrder - 1;
          if (nextOrder < 0) {
            nextOrder = defaultFolders.length - 1;
          }
        }

        // 找到对应顺序的文件夹并切换
        const nextFolder = defaultFolders.find(f => f.order === nextOrder);
        if (nextFolder) {
          await switchToFolder(nextFolder.id);
          
          // 添加切换动画效果
          const tabs = document.querySelectorAll('.folder-tab');
          tabs.forEach(tab => {
            if (tab.dataset.folderId === nextFolder.id) {
              tab.classList.add('switching');
              tab.style.transform = 'scale(1.2)';
              setTimeout(() => {
                tab.classList.remove('switching');
              }, 1500);
            } else {
              tab.style.transform = 'scale(1)';
            }
          });
        }
      } catch (error) {
        console.error('Error in wheel switching:', error);
      } finally {
        // 设置一个短暂的冷却时间
        setTimeout(() => {
          isProcessing = false;
        }, 150);
      }
    }, 50); // 50ms 的防抖延迟
  };
  
  // 添加或移除事件监听器的函数
  const updateWheelListener = (enabled) => {
    if (enabled) {
      if (!wheelEventListener) {
        main.addEventListener('wheel', wheelHandler, { passive: true });
        wheelEventListener = wheelHandler;
      }
    } else {
      if (wheelEventListener) {
        main.removeEventListener('wheel', wheelEventListener);
        wheelEventListener = null;
      }
    }
  };
  
  // 检查设置并初始化
  chrome.storage.sync.get({ enableWheelSwitching: false }, (result) => {
    isEnabled = result.enableWheelSwitching;
    updateWheelListener(isEnabled);
  });
  
  // 监听设置变化
  document.addEventListener('wheelSwitchingChanged', (event) => {
    isEnabled = event.detail.enabled;
    updateWheelListener(isEnabled);
  });
}

// 修改文件夹切换函数，确保同步更新所有状态
async function switchToFolder(folderId) {
  try {
    console.log('Switching to folder:', folderId);
    
    // 验证文件夹是否存在
    const results = await chrome.bookmarks.get(folderId);
    if (!results || results.length === 0) {
      throw new Error('Folder not found');
    }

    // 更新UI状态
    document.querySelectorAll('.folder-tab').forEach(tab => {
      const isActive = tab.dataset.folderId === folderId;
      tab.classList.toggle('active', isActive);
      tab.style.transform = isActive ? 'scale(1.2)' : 'scale(1)';
      tab.style.transition = 'transform 0.3s ease';
    });

    // 同步更新所有状态
    await Promise.all([
      updateBookmarksDisplay(folderId),
      updateFolderName(folderId),
      selectSidebarFolder(folderId)
    ]);

    // 保存最后访问的文件夹
    await chrome.storage.local.set({ 
      lastViewedFolder: folderId,
      lastViewedTime: Date.now()
    });
    
  } catch (error) {
    console.error('Error switching folder:', error);
    // 错误时回退到根目录
    await updateBookmarksDisplay('1');
    updateFolderName('1');
    selectSidebarFolder('1');
  }
}

function updateBookmarksDisplay(parentId, movedItemId, newIndex) {
  return new Promise((resolve, reject) => {
    // 首先检查缓存
    const cached = bookmarksCache.get(parentId);
    if (cached && !movedItemId) {
      // 如果有缓存且不是移动操作，直接使用缓存数据
      console.log('Using cached bookmarks for:', parentId);
      displayBookmarks({ id: parentId, children: cached.bookmarks });
      resolve();
      return;
    }

    // 如果没有缓存或是移动操作，从 Chrome API 获取数据
    chrome.bookmarks.getChildren(parentId, (bookmarks) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }

      const bookmarksList = document.getElementById('bookmarks-list');
      const bookmarksContainer = document.querySelector('.bookmarks-container');

      // 更新缓存
      bookmarksCache.set(parentId, bookmarks);

      // 显示书签
      displayBookmarks({ id: parentId, children: bookmarks });

      if (movedItemId) {
        highlightBookmark(movedItemId);
      }

      // 更新文件夹名称
      updateFolderName(parentId);

      resolve();
    });
  });
}

// 获取书栏的本地化名称
function getBookmarksBarName() {
  return new Promise((resolve) => {
    chrome.bookmarks.getTree(function(tree) {
      if (tree && tree[0] && tree[0].children) {
        const bookmarksBar = tree[0].children.find(child => child.id === '1');
        if (bookmarksBar) {
          resolve(bookmarksBar.title);
        } else {
          resolve('Bookmarks Bar'); // 默认英文名称
        }
      } else {
        resolve('Bookmarks Bar'); // 默认英文名称
      }
    });
  });
}

function getBookmarkPath(bookmarkId) {
  return new Promise((resolve, reject) => {
    getBookmarksBarName().then(bookmarksBarName => {
      function getParentRecursive(id, path = []) {
        chrome.bookmarks.get(id, function(results) {
          if (chrome.runtime.lastError) {
            reject(chrome.runtime.lastError);
            return;
          }
          if (results && results[0]) {
            path.unshift(results[0].title);
            if (results[0].parentId && results[0].parentId !== '0') {
              getParentRecursive(results[0].parentId, path);
            } else {
              // 确保书签栏名称总是作为第一个元素
              if (path[0] !== bookmarksBarName) {
                path.unshift(bookmarksBarName);
              }
              resolve(path);
            }
          } else {
            reject(new Error('Bookmark not found'));
          }
        });
      }
      getParentRecursive(bookmarkId);
    });
  });
}

function updateFolderName(bookmarkId) {
  const folderNameElement = document.getElementById('folder-name');
  if (!folderNameElement) return;

  // 清除所有内容
  folderNameElement.innerHTML = '';

  // 检查 bookmarkId 是否有效
  if (!bookmarkId || bookmarkId === 'undefined') {
    folderNameElement.textContent = getLocalizedMessage('bookmarks');
    return;
  }

  // 尝试获取书签路径
  getBookmarkPath(bookmarkId).then(pathArray => {
    let breadcrumbHtml = '';
    let currentPath = '';

    pathArray.forEach((part, index) => {
      currentPath += (index > 0 ? ' > ' : '') + part;
      breadcrumbHtml += `<span class="breadcrumb-item" data-path="${currentPath}">${getLocalizedMessage(part)}</span>`;
      if (index < pathArray.length - 1) {
        breadcrumbHtml += '<span class="breadcrumb-separator">&gt;</span>';
      }
    });

    folderNameElement.innerHTML = breadcrumbHtml;
    addBreadcrumbClickListeners();
  }).catch(error => {
    console.warn('Error updating folder name:', error);
    // 设置默认文本，并确保它被本地化
    folderNameElement.textContent = getLocalizedMessage('bookmarks');
  });
}

function addBreadcrumbClickListeners() {
  const breadcrumbItems = document.querySelectorAll('.breadcrumb-item');
  breadcrumbItems.forEach(item => {
    item.addEventListener('click', function () {
      const path = this.dataset.path;
      navigateToPath(path);
    });
  });
}

function navigateToPath(path) {
  const pathParts = path.split(' > ');
  
  // 获取书签栏的名称
  getBookmarksBarName().then(bookmarksBarName => {
    let currentId = '1'; // 默认从根目录开始
    let startIndex = 0;

    // 如果路径不是从书签栏开始，我们需要找到正确的起始点
    if (pathParts[0] !== bookmarksBarName) {
      chrome.bookmarks.search({title: pathParts[0]}, function(results) {
        if (results.length > 0) {
          currentId = results[0].id;
        }
        navigateRecursive(startIndex);
      });
    } else {
      startIndex = 1; // 如果从书签栏开始，跳过第一个元素
      navigateRecursive(startIndex);
    }

    function navigateRecursive(index) {
      if (index >= pathParts.length) {
        updateBookmarksDisplay(currentId);
        return;
      }

      chrome.bookmarks.getChildren(currentId, function(children) {
        const matchingChild = children.find(child => child.title === pathParts[index]);
        if (matchingChild) {
          currentId = matchingChild.id;
          navigateRecursive(index + 1);
        } else {
          updateBookmarksDisplay(currentId);
        }
      });
    }
  });
}

function displayBookmarks(bookmark) {
  const bookmarksList = document.getElementById('bookmarks-list');
  const bookmarksContainer = document.querySelector('.bookmarks-container');
  if (!bookmarksList) {
    return;
  }

  // 先移除 loaded 类
  bookmarksContainer.classList.remove('loaded');
  
  const fragment = document.createDocumentFragment();
  
  let itemsToDisplay = bookmark.children || [];
  
  itemsToDisplay.sort((a, b) => a.index - b.index);
  
  itemsToDisplay.forEach((child) => {
    if (child.url) {
      const card = createBookmarkCard(child, child.index);
      fragment.appendChild(card);
    } else {
      const folderCard = createFolderCard(child, child.index);
      fragment.appendChild(folderCard);
    }
  });
  
  bookmarksList.innerHTML = '';
  bookmarksList.appendChild(fragment);
  bookmarksList.dataset.parentId = bookmark.id;
  
  // 使用 requestAnimationFrame 确保在下一帧添加 loaded 类
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bookmarksContainer.classList.add('loaded');
    });
  });
  
  setupSortable();
}

function getColors(img) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = img.width;
  canvas.height = img.height;
  ctx.drawImage(img, 0, 0, img.width, img.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  let colors = {};

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const a = data[i + 3];
    if (a === 0) continue; // 跳过完全透明的像素
    const rgb = `${r},${g},${b}`;
    colors[rgb] = (colors[rgb] || 0) + 1;
  }

  const sortedColors = Object.entries(colors).sort((a, b) => b[1] - a[1]);
  
  if (sortedColors.length === 0) {
    // 如果图片完全透明，返回默认颜色
    return { primary: [200, 200, 200], secondary: [220, 220, 220] };
  }
  
  const primaryColor = sortedColors[0][0].split(',').map(Number);
  const secondaryColor = sortedColors.length > 1 
    ? sortedColors[1][0].split(',').map(Number)
    : primaryColor.map(c => Math.min(255, c + 20)); // 如果只有一种颜色，创建一个稍微亮的次要颜色

  return { primary: primaryColor, secondary: secondaryColor };
}



// 修改现有的颜色处理函数
function updateBookmarkColors(bookmark, img, card) {
  img.onload = function () {
    const colors = getColors(img);
    applyColors(card, colors);
    // 使用新的缓存系统
    ColorCache.set(bookmark.id, bookmark.url, colors);
  };

  img.onerror = function () {
    const defaultColors = {
      primary: [200, 200, 200],
      secondary: [220, 220, 220]
    };
    applyColors(card, defaultColors);
    ColorCache.set(bookmark.id, bookmark.url, defaultColors);
  };
}

// 修改创建书签卡片时的颜色处理
function createBookmarkCard(bookmark, index) {
  const card = document.createElement('a');
  card.href = bookmark.url;
  card.className = 'bookmark-card card';
  card.dataset.id = bookmark.id;
  card.dataset.parentId = bookmark.parentId;
  card.dataset.index = index.toString();
  card.dataset.title = bookmark.title || '';
  // [书签移动增强] 关闭 <a> 原生拖拽，避免和自定义拖拽（移动到文件夹）冲突
  card.setAttribute('draggable', 'false');

  const img = document.createElement('img');
  img.className = 'w-6 h-6 mr-2';
  img.src = `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(bookmark.url)}&size=32`;

  // 尝试从缓存获取颜色
  const cachedColors = localStorage.getItem(`bookmark-colors-${bookmark.id}`);
  
  if (cachedColors) {
    // 如果有缓存，直接应用缓存的颜色
    const colors = JSON.parse(cachedColors);
    applyColors(card, colors);
    
    // 只加载 favicon 图片，不重新计算颜色
    img.onload = null;
  } else {
    // 只在没有缓存时计算颜色
    img.onload = function() {
      const colors = getColors(img);
      applyColors(card, colors);
      localStorage.setItem(`bookmark-colors-${bookmark.id}`, JSON.stringify(colors));
    };
  }

  img.onerror = function() {
    // 处 favicon 加载失败的情况
    const defaultColors = { primary: [200, 200, 200], secondary: [220, 220, 220] };
    applyColors(card, defaultColors);
    localStorage.setItem(`bookmark-colors-${bookmark.id}`, JSON.stringify(defaultColors));
  };

  const favicon = document.createElement('div');
  favicon.className = 'favicon';
  favicon.appendChild(img);
  card.appendChild(favicon);

  const content = document.createElement('div');
  content.className = 'card-content';

  const title = document.createElement('div');
  title.className = 'card-title';
  title.textContent = bookmark.title;

  content.appendChild(title);
  card.appendChild(content);

  card.addEventListener('contextmenu', function(event) {
    event.preventDefault();
    event.stopPropagation(); // 阻止事件冒泡，防止触发文档级的contextmenu事件监听器
    console.log('Bookmark context menu triggered:', bookmark);
    showContextMenu(event, bookmark, 'bookmark'); // 明确指定类型为 'bookmark'
  });

  // 添加鼠标悬停效果
  card.addEventListener('mouseenter', function() {
    this.style.transform = 'scale(1.03)';
    this.style.boxShadow = '0 1px 1px rgba(0,0,0,0.01)';
    this.style.backgroundColor = 'rgba(255,255,255,1)';
  });

  card.addEventListener('mouseleave', function() {
    this.style.transform = 'scale(1)';
    this.style.boxShadow = '';
    this.style.backgroundColor = '';
  });

  // 在文件顶部添加防重复点击控制
  let isProcessingClick = false;
  const CLICK_COOLDOWN = 500; // 点击冷却时间

  // 只使用一个事件处理器
  card.addEventListener('click', async (e) => {
    // [书签移动增强] 刚结束拖拽时忽略这次点击，避免误打开书签
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    if (isProcessingClick) return;
    isProcessingClick = true;

    try {
      // 通过页面文件名判断环境
      const isSidePanel = window.location.pathname.endsWith('sidepanel.html');
      const isInternalUrl = bookmark.url.startsWith('chrome://') || 
                           bookmark.url.startsWith('chrome-extension://') ||
                           bookmark.url.startsWith('edge://') ||
                           bookmark.url.startsWith('about:');

      console.log('[Bookmark Click] Starting...', {
        url: bookmark.url,
        isInternalUrl: isInternalUrl,
        isSidePanel: isSidePanel
      });

      // 处理内部链接
      if (isInternalUrl) {
        console.log('[Bookmark Click] Opening internal URL');
        chrome.tabs.create({
          url: bookmark.url,
          active: true
        }).then(tab => {
          console.log('[Bookmark Click] Internal tab created successfully:', tab);
        }).catch(error => {
          console.error('[Bookmark Click] Failed to create internal tab:', error);
        });
        return;
      }

      // 处理普通链接
      if (isSidePanel) {
        console.log('[Bookmark Click] Opening in Side Panel mode');
        // 获取侧边栏模式下的链接打开方式设置
        chrome.storage.sync.get(['sidepanelOpenInNewTab', 'sidepanelOpenInSidepanel'], (result) => {
          // 默认在新标签页中打开
          const openInNewTab = result.sidepanelOpenInNewTab !== false;
          const openInSidepanel = result.sidepanelOpenInSidepanel === true;
          
          console.log('[Bookmark Click] Side Panel settings:', {
            openInNewTab: openInNewTab,
            openInSidepanel: openInSidepanel
          });
          
          if (openInSidepanel) {
            // 在侧边栏内打开链接
            console.log('[Bookmark Click] Opening in Side Panel iframe');
            // 使用 SidePanelManager 加载 URL
            try {
              // 检查 SidePanelManager 是否已定义
              if (typeof SidePanelManager === 'undefined') {
                // 如果未定义，则创建一个简单的加载函数
                console.log('[Bookmark Click] SidePanelManager not defined, using fallback method');
                const sidePanelContent = document.getElementById('side-panel-content');
                const sidePanelIframe = document.getElementById('side-panel-iframe');
                
                if (sidePanelContent && sidePanelIframe) {
                  sidePanelContent.style.display = 'block';
                  sidePanelIframe.src = bookmark.url;
                  
                  // 添加返回按钮
                  let backButton = document.querySelector('.back-to-links');
                  if (!backButton) {
                    backButton = document.createElement('div');
                    backButton.className = 'back-to-links';
                    backButton.innerHTML = '<span class="material-icons">arrow_back</span>';
                    document.body.appendChild(backButton);
                    
                    // 添加点击事件
                    backButton.addEventListener('click', () => {
                      sidePanelContent.style.display = 'none';
                      backButton.style.display = 'none';
                    });
                  }
                  
                  // 显示返回按钮
                  backButton.style.display = 'flex';
                } else {
                  console.error('[Bookmark Click] Side panel elements not found, falling back to new tab');
                  chrome.tabs.create({
                    url: bookmark.url,
                    active: true
                  });
                }
              } else if (window.sidePanelManager) {
                window.sidePanelManager.loadUrl(bookmark.url);
              } else {
                // 如果 SidePanelManager 已定义但实例不存在，创建一个新实例
                window.sidePanelManager = new SidePanelManager();
                window.sidePanelManager.loadUrl(bookmark.url);
              }
            } catch (error) {
              console.error('[Bookmark Click] Error using SidePanelManager:', error);
              // 出错时回退到在新标签页中打开
              chrome.tabs.create({
                url: bookmark.url,
                active: true
              });
            }
          } else if (openInNewTab) {
            // 在新标签页中打开
            chrome.tabs.create({
              url: bookmark.url,
              active: true
            }).then(tab => {
              console.log('[Bookmark Click] Tab created successfully:', tab);
            }).catch(error => {
              console.error('[Bookmark Click] Failed to create tab:', error);
            });
          }
        });
      } else {
        console.log('[Bookmark Click] Opening in Main Window mode');
        chrome.storage.sync.get(['openInNewTab'], (result) => {
          if (result.openInNewTab !== false) {
            window.open(bookmark.url, '_blank');
          } else {
            window.location.href = bookmark.url;
          }
        });
      }
    } catch (error) {
      console.error('[Bookmark Click] Error:', error);
    } finally {
      setTimeout(() => {
        isProcessingClick = false;
      }, CLICK_COOLDOWN);
    }
  });

  return card;
}

function adjustColor(r, g, b) {
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  let factor = 1;

  if (brightness < 128) {
    // 如果颜色太暗，增加亮度
    factor = 1 + (128 - brightness) / 128;
  } else if (brightness > 200) {
    // 如果颜色太亮，减少亮度
    factor = 1 - (brightness - 200) / 55;
  }

  return {
    r: Math.min(255, Math.round(r * factor)),
    g: Math.min(255, Math.round(g * factor)),
    b: Math.min(255, Math.round(b * factor))
  };
}

function applyColors(card, colors) {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const adjustedPrimary = adjustColor(colors.primary[0], colors.primary[1], colors.primary[2]);
  const adjustedSecondary = adjustColor(colors.secondary[0], colors.secondary[1], colors.secondary[2]);
  
  const opacity = isDark ? '0.1' : '0.06';
  card.style.background = `linear-gradient(135deg, 
    rgba(${adjustedPrimary.r}, ${adjustedPrimary.g}, ${adjustedPrimary.b}, ${opacity}), 
    rgba(${adjustedSecondary.r}, ${adjustedSecondary.g}, ${adjustedSecondary.b}, ${opacity}))`;
  card.style.border = `1px solid rgba(${adjustedPrimary.r}, ${adjustedPrimary.g}, ${adjustedPrimary.b}, ${isDark ? '0.1' : '0.01'})`;
}

function openInNewWindow(url) {
  chrome.windows.create({ url: url }, function (window) {
    console.log('New window opened with id: ' + window.id);
  });
}

function openInIncognito(url) {
  chrome.windows.create({ url: url, incognito: true }, function (window) {
    console.log('New incognito window opened with id: ' + window.id);
  });
}

// Encapsulate toast and bookmark link copier functionality in a closure
const Utilities = (function() {
  let toastTimeout;

  function showToast(message = getLocalizedMessage('moreSearchSupportToast'), duration = 1500) {
    const toast = document.getElementById('more-button-toast');
    if (!toast) {
      console.error('Toast element not found');
      return;
    }

    // If toast is already showing, clear the previous timeout
    if (toast.classList.contains('show')) {
      clearTimeout(toastTimeout);
      toast.classList.remove('show');
      setTimeout(() => showToast(message, duration), 300); // Try showing again after a short delay
      return;
    }

    const toastMessage = toast.querySelector('p');
    if (toastMessage) {
      toastMessage.textContent = message;
    }

    toast.classList.add('show');

    toastTimeout = setTimeout(() => {
      toast.classList.remove('show');
    }, duration);
  }

  function copyBookmarkLink(bookmark) {
    try {
      if (!bookmark || !bookmark.url) {
        throw new Error('No valid bookmark link found');
      }
      navigator.clipboard.writeText(bookmark.url).then(() => {
        showToast(getLocalizedMessage('linkCopied'));
      }).catch(err => {
        console.error('Failed to copy link:', err);
        showToast(getLocalizedMessage('copyLinkFailed'));
      });
    } catch (error) {
      console.error('Error copying bookmark link:', error);
      if (error.message === 'Extension context invalidated.') {
        showToast(getLocalizedMessage('extensionReloaded'));
      } else {
        showToast(getLocalizedMessage('copyLinkFailed'));
      }
    }
  }

  return {
    showToast: showToast,
    copyBookmarkLink: copyBookmarkLink
  };
})();

// 修改 showContextMenu 函数
function showContextMenu(event, item, type = 'bookmark') {
  // 先关闭所有已存在的上下文菜单
  const existingMenus = document.querySelectorAll('.custom-context-menu');
  existingMenus.forEach(menu => {
    if (menu !== contextMenu && menu.style.display !== 'none') {
      menu.style.display = 'none';
    }
  });

  // 如果上下文菜单不存在，则创建一个新的
  if (!contextMenu) {
    contextMenu = createContextMenu();
  }

  if (!contextMenu) {
    console.error('Failed to create context menu');
    return;
  }

  // 清除之前的状态
  itemToDelete = null;
  currentBookmark = null;
  
  // 设置当前项目，确保包含类型信息
  currentBookmark = {
    id: item.id || item.dataset?.id,
    title: item.title || item.querySelector?.('.card-title')?.textContent || item.querySelector?.('span')?.textContent,
    url: item.url || item.dataset?.url,
    type: item.type || type  // 优先使用项目自带的类型，否则使用传入的类型
  };

  // 先显示菜单但设为不可见，以便获取其尺寸
  contextMenu.style.display = 'block';
  contextMenu.style.visibility = 'hidden';
  contextMenu.style.left = '0';
  contextMenu.style.top = '0';

  // [书签移动增强] 快捷链接不支持"移动到文件夹"，直接隐藏该菜单项
  const moveMenuItem = contextMenu.querySelector('.tm-menu-item-move');
  if (moveMenuItem) {
    moveMenuItem.style.display = currentBookmark.type === 'quickLink' ? 'none' : '';
  }
  
  // 获取视窗尺寸
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  
  // 等待一下以确保菜单已渲染
  setTimeout(() => {
    const menuRect = contextMenu.getBoundingClientRect();
    
    // 计算最佳位置
    let left = event.clientX;
    let top = event.clientY;
    
    // 检查右侧空间
    if (left + menuRect.width > viewportWidth) {
      // 如果右侧空间不足，尝试将菜单放在点击位置的左侧
      left = Math.max(5, left - menuRect.width);
    }
    
    // 检查底部空间
    if (top + menuRect.height > viewportHeight) {
      // 如果底部空间不足，尝试将菜单放在点击位置的上方
      top = Math.max(5, viewportHeight - menuRect.height - 5);
    }
    
    // 应用计算后的位置
    contextMenu.style.left = `${left}px`;
    contextMenu.style.top = `${top}px`;
    
    // 使菜单可见
    contextMenu.style.visibility = 'visible';
  }, 0);
}



// 新增函数：根据类型创建菜单项
function createContextMenuItems(contextMenu, type) {
  const menuItems = [
    { text: getLocalizedMessage('openInNewTab'), icon: 'open_in_new', action: () => currentBookmark && window.open(currentBookmark.url, '_blank') },
    { text: getLocalizedMessage('openInNewWindow'), icon: 'launch', action: () => currentBookmark && openInNewWindow(currentBookmark.url) },
    { text: getLocalizedMessage('openInIncognito'), icon: 'visibility_off', action: () => currentBookmark && openInIncognito(currentBookmark.url) },
    { text: getLocalizedMessage('editQuickLink'), icon: 'edit', action: () => currentBookmark && openEditDialog(currentBookmark) },
    // [书签移动增强] 右键"移动到指定文件夹"
    {
      text: getLocalizedMessage('moveToFolder'),
      icon: 'drive_file_move',
      className: 'tm-menu-item-move',
      action: () => {
        if (type === 'quickLink' || !currentBookmark) return;
        openMoveToFolderDialog(currentBookmark);
      }
    },
    { 
      text: type === 'quickLink' ? getLocalizedMessage('deleteQuickLink') : getLocalizedMessage('deleteBookmark'), 
      icon: 'delete', 
      action: () => {
        console.log('=== Delete Action Triggered ===');
        console.log('Current bookmark:', currentBookmark);
        console.log('Menu type:', type);
        
        if (!currentBookmark) {
          console.error('No item selected for deletion');
          return;
        }

        // 使用全局的 itemToDelete 变量
        itemToDelete = {
          type: currentBookmark.type,  // 使用当前项目的类型
          data: {
            id: currentBookmark.id,
            title: currentBookmark.title,
            url: currentBookmark.url,
            type: currentBookmark.type  // 确保在 data 中也保存类型信息
          }
        };
        
        console.log('Set itemToDelete:', itemToDelete);
        
        // 根据类型显示不同的确认消息
        const message = itemToDelete.type === 'quickLink' 
          ? chrome.i18n.getMessage("confirmDeleteQuickLink", [`<strong>${itemToDelete.data.title}</strong>`])
          : chrome.i18n.getMessage("confirmDeleteBookmark", [`<strong>${itemToDelete.data.title}</strong>`]);
        
        console.log('Showing confirmation dialog with message:', message);
        
        showConfirmDialog(message, () => {
          console.log('=== Delete Confirmation Callback ===');
          console.log('itemToDelete:', itemToDelete);
          
          if (itemToDelete && itemToDelete.data) {
            if (itemToDelete.type === 'quickLink') {
              console.log('Deleting quick link:', itemToDelete.data);
              deleteQuickLink(itemToDelete.data);
            } else {
              console.log('Deleting bookmark:', itemToDelete.data);
              deleteBookmark(itemToDelete.data.id, itemToDelete.data.title);
            }
          } else {
            console.error('Invalid itemToDelete state:', itemToDelete);
          }
        });
      }
    },
    { text: getLocalizedMessage('copyLink'), icon: 'content_copy', action: () => currentBookmark && Utilities.copyBookmarkLink(currentBookmark) },
    { text: getLocalizedMessage('createQRCode'), icon: 'qr_code', action: () => currentBookmark && createQRCode(currentBookmark.url, currentBookmark.title) }
  ];

  menuItems.forEach(item => {
    const menuItem = document.createElement('div');
    menuItem.className = 'custom-context-menu-item';
    
    const icon = document.createElement('span');
    icon.className = 'material-icons';
    icon.innerHTML = ICONS[item.icon];
    icon.style.marginRight = '8px';
    icon.style.fontSize = '18px';
    
    const text = document.createElement('span');
    text.textContent = item.text;

    menuItem.appendChild(icon);
    menuItem.appendChild(text);

    menuItem.addEventListener('click', () => {
      if (typeof item.action === 'function') {
        item.action();
      }
      contextMenu.style.display = 'none';
    });

    menu.appendChild(menuItem);
  });
}

function showDeleteConfirmDialog() {
  if (!itemToDelete || !itemToDelete.data) {
    console.error('Invalid delete item:', itemToDelete);
    return;
  }

  console.log('=== Showing Delete Confirm Dialog ===');
  console.log('Item to delete:', itemToDelete);

  const confirmDialog = document.getElementById('confirm-dialog');
  const confirmMessage = document.getElementById('confirm-dialog-message');
  const confirmButton = document.getElementById('confirm-delete-button');
  const cancelButton = document.getElementById('cancel-delete-button');

  if (!confirmDialog || !confirmMessage || !confirmButton || !cancelButton) {
    console.error('Required dialog elements not found');
    return;
  }

  // 清空之前的消息
  confirmMessage.innerHTML = '';
  
  // 根据类型显示不同的确认消息
  const message = itemToDelete.type === 'quickLink' 
    ? chrome.i18n.getMessage("confirmDeleteQuickLink", [`<strong>${itemToDelete.data.title}</strong>`])
    : chrome.i18n.getMessage("confirmDeleteBookmark", [`<strong>${itemToDelete.data.title}</strong>`]);
  confirmMessage.innerHTML = message;
  
  console.log('Showing confirmation dialog for:', {
    type: itemToDelete.type,
    title: itemToDelete.data.title
  });
  
  confirmDialog.style.display = 'block';

  const handleConfirm = () => {
    console.log('=== Delete Confirmed ===');
    console.log('Deleting item:', itemToDelete);
    
    if (itemToDelete.type === 'quickLink') {
      deleteQuickLink(itemToDelete.data);
    } else {
      deleteBookmark(itemToDelete.data.id, itemToDelete.data.title);
    }
    
    confirmDialog.style.display = 'none';
    cleanup();
    itemToDelete = null;
  };

  const handleCancel = () => {
    console.log('=== Delete Cancelled ===');
    console.log('Cancelled item:', itemToDelete);
    confirmDialog.style.display = 'none';
    cleanup();
    itemToDelete = null;
  };

  const cleanup = () => {
    console.log('Cleaning up event listeners and state');
    confirmButton.removeEventListener('click', handleConfirm);
    cancelButton.removeEventListener('click', handleCancel);
    itemToDelete = null;
  };

  // 设置事件监听器
  confirmButton.removeEventListener('click', handleConfirm);
  cancelButton.removeEventListener('click', handleCancel);
  confirmButton.addEventListener('click', handleConfirm);
  cancelButton.addEventListener('click', handleCancel);
}

// 在创建快捷链接卡片时
function createQuickLinkCard(quickLink) {
  const card = document.createElement('div');
  card.className = 'quick-link-item-container';
  card.dataset.url = quickLink.url;
  card.dataset.id = quickLink.id;
  card.dataset.type = 'quickLink';  // 明确设置类型

  // ... 其他代码保持不变 ...

  card.addEventListener('contextmenu', function(event) {
    event.preventDefault();
    console.log('=== Quick Link Context Menu Triggered ===');
    console.log('Quick link data:', quickLink);
    console.log('Card dataset:', this.dataset);
    
    // 构造完整的快捷链接对象
    const quickLinkData = {
      id: quickLink.id || this.dataset.id,
      title: quickLink.title || this.querySelector('span').textContent,
      url: quickLink.url || this.dataset.url,
      type: 'quickLink'  // 明确指定类型
    };
    
    console.log('Constructed quickLinkData:', quickLinkData);
    showContextMenu(event, quickLinkData, 'quickLink');
  });

  // ... 其他代码保持不变 ...
}

// 在确认对话框关闭时清理数据
function closeConfirmDialog() {
  const confirmDialog = document.getElementById('confirm-dialog');
  if (confirmDialog) {
    confirmDialog.style.display = 'none';
    // 清理所有相关数据
    currentBookmark = null;
    itemToDelete = null;
  }
}

// 分别定义两个函数处理不同类型的删除
function confirmBookmarkDeletion(bookmark) {
  console.log('=== Starting Bookmark Deletion Process ===');
  console.log('Input bookmark:', bookmark);
  console.log('Current states before setting:', {
    itemToDelete,
    currentBookmark
  });

  if (!bookmark || !bookmark.id) {
    console.error('Invalid bookmark data:', bookmark);
    return;
  }

  // 设置当前要删除的书签
  itemToDelete = { ...bookmark };
  
  console.log('States after setting bookmark:', {
    itemToDelete,
    currentBookmark
  });

  const confirmDialog = document.getElementById('confirm-dialog');
  const confirmMessage = document.getElementById('confirm-dialog-message');
  const confirmButton = document.getElementById('confirm-delete-button');
  const cancelButton = document.getElementById('cancel-delete-button');

  if (!confirmDialog || !confirmMessage || !confirmButton || !cancelButton) {
    console.error('Required dialog elements not found');
    return;
  }

  // 清空之前的消息
  confirmMessage.innerHTML = '';
  
  // 只显示书签删除的确认消息
  confirmMessage.innerHTML = chrome.i18n.getMessage(
    "confirmDeleteBookmark", 
    [`<strong>${bookmark.title}</strong>`]
  );
  
  confirmDialog.style.display = 'block';

  const handleConfirm = () => {
    console.log('=== Bookmark Deletion Confirmed ===');
    console.log('Deleting bookmark:', itemToDelete);
    deleteBookmark(itemToDelete);
    confirmDialog.style.display = 'none';
    cleanup();
    clearDeleteStates();
  };

  const handleCancel = () => {
    console.log('=== Bookmark Deletion Cancelled ===');
    console.log('States before cleanup:', {
      itemToDelete,
      currentBookmark
    });
    confirmDialog.style.display = 'none';
    cleanup();
    clearDeleteStates();
  };

  const cleanup = () => {
    confirmButton.removeEventListener('click', handleConfirm);
    cancelButton.removeEventListener('click', handleCancel);
  };

  // 设置事件监听器
  confirmButton.removeEventListener('click', handleConfirm);
  cancelButton.removeEventListener('click', handleCancel);
  confirmButton.addEventListener('click', handleConfirm);
  cancelButton.addEventListener('click', handleCancel);
}

function confirmQuickLinkDeletion(quickLink) {
  console.log('=== Starting QuickLink Deletion Process ===');
  console.log('Input quickLink:', quickLink);
  console.log('Current states before setting:', {
    itemToDelete,
    currentBookmark
  });

  if (!quickLink || !quickLink.id) {
    console.error('Invalid quick link data:', quickLink);
    return;
  }

  // 设置当前要删除的快捷链接
  itemToDelete = { ...quickLink };

  console.log('States after setting quickLink:', {
    itemToDelete,
    currentBookmark
  });

  const confirmDialog = document.getElementById('confirm-dialog');
  const confirmMessage = document.getElementById('confirm-dialog-message');
  const confirmButton = document.getElementById('confirm-delete-button');
  const cancelButton = document.getElementById('cancel-delete-button');

  if (!confirmDialog || !confirmMessage || !confirmButton || !cancelButton) {
    console.error('Required dialog elements not found');
    return;
  }

  // 清空之前的消息
  confirmMessage.innerHTML = '';
  
  // 只显示快捷链接删除的确认消息
  confirmMessage.innerHTML = chrome.i18n.getMessage(
    "confirmDeleteQuickLink", 
    [`<strong>${quickLink.title}</strong>`]
  );
  
  confirmDialog.style.display = 'block';

  const handleConfirm = () => {
    console.log('=== QuickLink Deletion Confirmed ===');
    console.log('Deleting quickLink:', itemToDelete);
    deleteQuickLink(itemToDelete);
    confirmDialog.style.display = 'none';
    cleanup();
    clearDeleteStates();
  };

  const handleCancel = () => {
    console.log('=== QuickLink Deletion Cancelled ===');
    console.log('States before cleanup:', {
      itemToDelete,
      currentBookmark
    });
    confirmDialog.style.display = 'none';
    cleanup();
    clearDeleteStates();
  };

  const cleanup = () => {
    console.log('Cleaning up QuickLink deletion event listeners');
    confirmButton.removeEventListener('click', handleConfirm);
    cancelButton.removeEventListener('click', handleCancel);
  };

  // 设置事件监听器
  confirmButton.removeEventListener('click', handleConfirm);
  cancelButton.removeEventListener('click', handleCancel);
  confirmButton.addEventListener('click', handleConfirm);
  cancelButton.addEventListener('click', handleCancel);
}

// 新增：清理所有删除相关的状态
function clearDeleteStates() {
  console.log('=== Clearing All Delete States ===');
  console.log('States before clearing:', {
    itemToDelete,
    currentBookmark
  });
  
  itemToDelete = null;
  currentBookmark = null;
  
  console.log('States after clearing:', {
    itemToDelete,
    currentBookmark
  });
}

// 修改 showConfirmDialog 函数
function showConfirmDialog(message, callback) {
  // 先保存当前状态的副本
  const currentState = {
    itemToDelete: itemToDelete ? { ...itemToDelete } : null,
    currentBookmark: currentBookmark ? { ...currentBookmark } : null,
    type: itemToDelete ? itemToDelete.type : 'unknown'  // 从 itemToDelete 获取类型
  };
  
  console.log('Current state:', currentState);
  
  const confirmDialog = document.getElementById('confirm-dialog');
  const confirmMessage = document.getElementById('confirm-dialog-message');
  const confirmQuickLinkMessage = document.getElementById('confirm-delete-quick-link-message');
  const confirmButton = document.getElementById('confirm-delete-button');
  const cancelButton = document.getElementById('cancel-delete-button');

  if (!confirmDialog || !confirmMessage || !confirmButton || !cancelButton) {
    console.error('Required dialog elements not found');
    return;
  }

  // 清空所有确认消息
  confirmMessage.innerHTML = '';
  if (confirmQuickLinkMessage) {
    confirmQuickLinkMessage.innerHTML = '';
    confirmQuickLinkMessage.style.display = 'none';
  }
  
  // 根据 itemToDelete 的类型显示相应的消息
  if (itemToDelete && itemToDelete.type === 'quickLink') {
    if (confirmQuickLinkMessage) {
      confirmQuickLinkMessage.innerHTML = message;
      confirmQuickLinkMessage.style.display = 'block';
      confirmMessage.style.display = 'none';
    }
  } else {
    confirmMessage.innerHTML = message;
    confirmMessage.style.display = 'block';
    if (confirmQuickLinkMessage) {
      confirmQuickLinkMessage.style.display = 'none';
    }
  }

  confirmDialog.style.display = 'block';

  const handleConfirm = () => {
    console.log('Confirm clicked. Current state:', currentState);
    if (typeof callback === 'function') {
      callback();
    }
    confirmDialog.style.display = 'none';
    cleanup();
  };

  const handleCancel = () => {
    console.log('Cancel clicked. Clearing state...');
    confirmDialog.style.display = 'none';
    
    // 清空所有确认消息
    confirmMessage.innerHTML = '';
    confirmMessage.style.display = 'block';
    if (confirmQuickLinkMessage) {
      confirmQuickLinkMessage.innerHTML = '';
      confirmQuickLinkMessage.style.display = 'none';
    }
    
    // 使用之前保存的状态副本记录日志
    console.log('State before cancel:', currentState);
    
    clearAllStates();
    cleanup();
  };

  const cleanup = () => {
    console.log('Cleaning up event listeners');
    confirmButton.removeEventListener('click', handleConfirm);
    cancelButton.removeEventListener('click', handleCancel);
  };

  // 移除旧的事件监听器并添加新的
  confirmButton.removeEventListener('click', handleConfirm);
  cancelButton.removeEventListener('click', handleCancel);
  confirmButton.addEventListener('click', handleConfirm);
  cancelButton.addEventListener('click', handleCancel);
}

// 新增一个函数来清理所有状态
function clearAllStates() {
  itemToDelete = null;
  currentBookmark = null;
  
  // 隐藏上下文菜单
  if (contextMenu) {
    contextMenu.style.display = 'none';
  }
}

function handleBookmarkDeletion() {
  console.log('=== Handling Bookmark Deletion ===');
  console.log('Current itemToDelete:', itemToDelete);
  
  if (!itemToDelete || !itemToDelete.data) {
    console.error('No valid bookmark to delete');
    Utilities.showToast(getLocalizedMessage('deleteBookmarkError'));
    clearAllStates();
    return;
  }

  // 关闭确认对话框
  const confirmDialog = document.getElementById('confirm-dialog');
  if (confirmDialog) {
    confirmDialog.style.display = 'none';
  }

  // 执行删除操作
  deleteBookmark(itemToDelete.data.id, itemToDelete.data.title);

  // 清理状态
  clearAllStates();
}

function deleteBookmark(bookmarkId, bookmarkTitle) {
  if (!bookmarkId) {
    console.error('No bookmark ID provided for deletion');
    return;
  }

  // 先从界面上移除书签卡片
  const bookmarkCard = document.querySelector(`.bookmark-card[data-id="${bookmarkId}"]`);
  if (bookmarkCard) {
    // 添加淡出动画
    bookmarkCard.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
    bookmarkCard.style.opacity = '0';
    bookmarkCard.style.transform = 'scale(0.95)';
    
    // 等待动画完成后移除元素
    setTimeout(() => {
      bookmarkCard.remove();
    }, 300);
  }

  // 然后调用 Chrome API 删除书签
  chrome.bookmarks.remove(bookmarkId, function() {
    if (chrome.runtime.lastError) {
      console.error('Error deleting bookmark:', chrome.runtime.lastError);
      Utilities.showToast(getLocalizedMessage('deleteBookmarkError'));
      
      // 如果删除失败，恢复书签卡片
      if (bookmarkCard && bookmarkCard.parentNode) {
        bookmarkCard.style.opacity = '1';
        bookmarkCard.style.transform = 'scale(1)';
      }
    } else {
      // 保留成功删除的日志，但简化
      Utilities.showToast(getLocalizedMessage('deleteSuccess'));
      
      // 清除相关缓存
      bookmarksCache.clear();
      
      // 更新父文件夹的显示
      const parentId = document.getElementById('bookmarks-list').dataset.parentId;
      if (parentId) {
        // 不需要完全刷新，因为我们已经从界面上移除了书签卡片
        // 但我们需要更新缓存和排序
        chrome.bookmarks.getChildren(parentId, (bookmarks) => {
          if (!chrome.runtime.lastError) {
            bookmarkOrderCache[parentId] = bookmarks.map(b => b.id);
          }
        });
      }
    }
  });
}

function showToast(message, duration = 3000) {
  const toast = document.getElementById('toast');
  if (!toast) {
    console.error('Toast element not found');
    return;
  }
  toast.textContent = message;
  toast.style.display = 'block';
  toast.classList.add('show');

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => {
      toast.style.display = 'none';
    }, 300);
  }, duration);
}



// [v1.253] 主页文件夹填充色：只影响主页卡片，不改真实书签/文件夹颜色，侧边栏不受影响
// [v1.254] 15 个精选色（按色相排列，白字对比足够）+ 自定义取色
const FOLDER_TINT_COLORS = [
  '#f2542d', // 品牌橙红
  '#e11d48', // 玫瑰红
  '#db2777', // 玫粉
  '#9333ea', // 紫罗兰
  '#4f46e5', // 靛蓝
  '#2563eb', // 宝蓝
  '#0891b2', // 青
  '#0d9488', // 蓝绿
  '#059669', // 翡翠
  '#65a30d', // 橄榄
  '#ca8a04', // 金
  '#ea580c', // 珊瑚
  '#b45309', // 琥珀棕
  '#475569', // 石板灰
  '#1e293b'  // 墨蓝
];

function getFolderTintSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ folderTintEnabled: true, folderDisplayColors: {} }, resolve);
  });
}

// 把 #rrggbb 调亮 / 调暗，用于生成填充色渐变
function tmTintShades(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return { light: hex, dark: hex };
  const num = parseInt(m[1], 16);
  const rgb = [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  const mix = (target, ratio) => rgb
    .map((c) => Math.round(c + (target - c) * ratio))
    .map((c) => Math.max(0, Math.min(255, c)));
  const toHex = (arr) => '#' + arr.map((c) => c.toString(16).padStart(2, '0')).join('');
  return { light: toHex(mix(255, 0.16)), dark: toHex(mix(0, 0.14)) };
}

function applyFolderTintToCard(card, settings) {
  if (!card || !card.dataset || !card.dataset.id) return;
  const enabled = settings.folderTintEnabled !== false;
  const color = enabled ? (settings.folderDisplayColors || {})[card.dataset.id] : null;

  if (color) {
    // 渐变填充（左上偏亮、右下偏深），比纯色块更有质感
    const shades = tmTintShades(color);
    card.classList.add('tm-folder-tinted');
    card.style.setProperty('--tm-folder-tint', color);
    card.style.setProperty('background', `linear-gradient(135deg, ${shades.light} 0%, ${color} 58%, ${shades.dark} 100%)`, 'important');
    card.style.setProperty('border-color', 'rgba(255, 255, 255, 0.16)', 'important');
  } else {
    card.classList.remove('tm-folder-tinted');
    card.style.removeProperty('--tm-folder-tint');
    card.style.removeProperty('background');
    card.style.removeProperty('border-color');
    const cached = ColorCache.get(card.dataset.id, 'folder');
    applyColors(card, cached || { primary: [230, 230, 230], secondary: [240, 240, 240] });
  }
}

async function refreshFolderTints() {
  const settings = await getFolderTintSettings();
  document.querySelectorAll('#bookmarks-list .bookmark-folder[data-id]').forEach((card) => {
    applyFolderTintToCard(card, settings);
  });
}

// [v1.253] 文件夹填充色：独立浮层（不再塞进右键菜单，避免菜单自动收起把它带走）
function closeFolderColorPalette() {
  const el = document.getElementById('tm-folder-palette');
  if (el) el.remove();
  document.removeEventListener('mousedown', tmFolderPaletteOutside, true);
  document.removeEventListener('keydown', tmFolderPaletteEsc, true);
}

function tmFolderPaletteOutside(event) {
  const el = document.getElementById('tm-folder-palette');
  if (el && !el.contains(event.target)) closeFolderColorPalette();
}

function tmFolderPaletteEsc(event) {
  if (event.key === 'Escape') closeFolderColorPalette();
}

async function toggleFolderColorPalette(menu, folderCard) {
  if (!folderCard) return;
  const opened = document.getElementById('tm-folder-palette');
  if (opened) { closeFolderColorPalette(); return; }

  const folderId = folderCard.dataset.id;
  const settings = await getFolderTintSettings();
  const current = (settings.folderDisplayColors || {})[folderId];

  const pop = document.createElement('div');
  pop.id = 'tm-folder-palette';
  pop.className = 'tm-folder-palette';

  const title = document.createElement('div');
  title.className = 'tm-folder-palette-title';
  title.textContent = getLocalizedMessage('folderTintTitle') || '填充色';
  pop.appendChild(title);

  const grid = document.createElement('div');
  grid.className = 'tm-folder-palette-grid';
  FOLDER_TINT_COLORS.forEach((color) => {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'tm-folder-color-swatch' + (current === color ? ' selected' : '');
    swatch.style.backgroundColor = color;
    swatch.title = color;
    swatch.setAttribute('aria-label', color);
    swatch.addEventListener('click', (event) => {
      event.stopPropagation();
      chrome.storage.sync.get({ folderDisplayColors: {} }, (result) => {
        const colors = { ...(result.folderDisplayColors || {}) };
        colors[folderId] = color;
        chrome.storage.sync.set({ folderDisplayColors: colors }, () => {
          refreshFolderTints();
          Utilities.showToast(getLocalizedMessage('folderColorSaved'));
          closeFolderColorPalette();
        });
      });
    });
    grid.appendChild(swatch);
  });

  // 第 16 格：自定义取色（原生取色器）
  const customCell = document.createElement('label');
  customCell.className = 'tm-folder-palette-custom';
  customCell.title = getLocalizedMessage('customFolderColor') || '自定义颜色';
  const colorInput = document.createElement('input');
  colorInput.type = 'color';
  colorInput.value = current || FOLDER_TINT_COLORS[0];
  customCell.appendChild(colorInput);
  const customLabel = document.createElement('span');
  customLabel.textContent = '+';
  customCell.appendChild(customLabel);
  colorInput.addEventListener('click', (event) => event.stopPropagation());
  colorInput.addEventListener('change', (event) => {
    event.stopPropagation();
    const color = colorInput.value;
    chrome.storage.sync.get({ folderDisplayColors: {} }, (result) => {
      const colors = { ...(result.folderDisplayColors || {}) };
      colors[folderId] = color;
      chrome.storage.sync.set({ folderDisplayColors: colors }, () => {
        refreshFolderTints();
        Utilities.showToast(getLocalizedMessage('folderColorSaved'));
        closeFolderColorPalette();
      });
    });
  });
  grid.appendChild(customCell);

  pop.appendChild(grid);

  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'tm-folder-color-clear';
  clear.textContent = getLocalizedMessage('clearFolderColor') || '清除填充色';
  clear.addEventListener('click', (event) => {
    event.stopPropagation();
    chrome.storage.sync.get({ folderDisplayColors: {} }, (result) => {
      const colors = { ...(result.folderDisplayColors || {}) };
      delete colors[folderId];
      chrome.storage.sync.set({ folderDisplayColors: colors }, () => {
        refreshFolderTints();
        Utilities.showToast(getLocalizedMessage('folderColorCleared'));
        closeFolderColorPalette();
      });
    });
  });
  pop.appendChild(clear);

  document.body.appendChild(pop);

  // 贴着文件夹卡片右下角弹出，并保证不超出视口
  const rect = folderCard.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - popRect.width / 2;
  let top = rect.bottom + 8;
  left = Math.max(8, Math.min(left, window.innerWidth - popRect.width - 8));
  if (top + popRect.height > window.innerHeight - 8) top = rect.top - popRect.height - 8;
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.max(8, Math.round(top))}px`;

  if (menu) menu.style.display = 'none';

  setTimeout(() => {
    document.addEventListener('mousedown', tmFolderPaletteOutside, true);
    document.addEventListener('keydown', tmFolderPaletteEsc, true);
  }, 0);
}

function createFolderCard(folder, index) {
  const card = document.createElement('div');
  card.className = 'bookmark-folder card';
  card.dataset.id = folder.id;
  card.dataset.parentId = folder.parentId;
  card.dataset.index = index.toString();
  card.dataset.title = folder.title || '';
  // [书签移动增强] 文件夹卡片可以作为拖拽目标 / 也可被拖动
  card.setAttribute('draggable', 'false');

  const icon = document.createElement('span');
  icon.className = 'material-icons mr-2';
  icon.innerHTML = ICONS.folder;
  
  const content = document.createElement('div');
  content.className = 'card-content';
  
  const title = document.createElement('div');
  title.className = 'card-title';
  title.textContent = folder.title;
  
  content.appendChild(title);
  card.appendChild(icon);
  card.appendChild(content);

  // Add click event handler to display folder contents
  card.addEventListener('click', function(event) {
    // [书签移动增强] 刚结束拖拽时不进入文件夹
    if (Date.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    updateBookmarksDisplay(folder.id);
    updateFolderName(folder.id);
  });

  // 从缓存获取文件夹颜色
  const cachedColors = ColorCache.get(folder.id, 'folder');
  if (cachedColors) {
    applyColors(card, cachedColors);
  } else {
    // 为文件夹生成默认颜色
    const defaultColors = {
      primary: [230, 230, 230],    // 稍微浅一点的灰色
      secondary: [240, 240, 240]    // 更浅的灰色
    };
    applyColors(card, defaultColors);
    ColorCache.set(folder.id, 'folder', defaultColors);
  }

  // [v1.253] 应用主页专属填充色（不写回书签数据）
  getFolderTintSettings().then((settings) => applyFolderTintToCard(card, settings));

  // 修改右键点击事件，使用文件夹的上下文菜单
  card.addEventListener('contextmenu', async function (event) {
    event.preventDefault();
    event.stopPropagation();
    
    console.log('Folder card right click:', {
      folderId: card.dataset.id,
      folderTitle: card.querySelector('.card-title')?.textContent
    });
    
    // 确保文件夹上下文菜单存在
    if (!bookmarkFolderContextMenu) {
      bookmarkFolderContextMenu = createBookmarkFolderContextMenu();
    }

    if (!bookmarkFolderContextMenu) {
      console.error('Failed to create bookmark folder context menu');
      return;
    }

    // 更新当前文件夹
    currentBookmarkFolder = card;
    
    // 重新创建菜单项以反映当前文件夹的状态
    await createMenuItems(bookmarkFolderContextMenu);
    
    // 先显示菜单但设为不可见，以便获取其尺寸
    bookmarkFolderContextMenu.style.display = 'block';
    bookmarkFolderContextMenu.style.visibility = 'hidden';
    bookmarkFolderContextMenu.style.left = '0';
    bookmarkFolderContextMenu.style.top = '0';
    
    // 获取视窗尺寸
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    
    // 等待一下以确保菜单已渲染
    setTimeout(() => {
      const menuRect = bookmarkFolderContextMenu.getBoundingClientRect();
      
      // 计算最佳位置
      let left = event.clientX;
      let top = event.clientY;
      
      // 检查右侧空间
      if (left + menuRect.width > viewportWidth) {
        // 如果右侧空间不足，尝试将菜单放在点击位置的左侧
        left = Math.max(5, left - menuRect.width);
      }
      
      // 检查底部空间
      if (top + menuRect.height > viewportHeight) {
        // 如果底部空间不足，尝试将菜单放在点击位置的上方
        top = Math.max(5, viewportHeight - menuRect.height - 5);
      }
      
      // 应用计算后的位置
      bookmarkFolderContextMenu.style.left = `${left}px`;
      bookmarkFolderContextMenu.style.top = `${top}px`;
      
      // 使菜单可见
      bookmarkFolderContextMenu.style.visibility = 'visible';
    }, 0);

    // 隐藏其他上下文菜单
    if (contextMenu) {
      contextMenu.style.display = 'none';
    }
  });

  return card;
}

function setupSortable() {
  const bookmarksList = document.getElementById('bookmarks-list');
  if (bookmarksList) {
    // [书签移动增强] 主区域的卡片改为自定义拖拽：
    // 1) 列表内拖动仍然可以排序；
    // 2) 拖到侧边栏文件夹、或网格里的文件夹卡片上，就把书签移动到该文件夹。
    // （原来这里用的是 Sortable 实例，只能在同一个列表内部换位置，无法跨文件夹）
    initializeBookmarkDragDrop();
  } else {
    console.error('Bookmarks list element not found');
  }

  const categoriesList = document.getElementById('categories-list');
  if (categoriesList && !categoriesList.dataset.tmSortableBound) {
    // [书签同步增强] 侧边栏会随书签变化重新渲染，这里只绑定一次 Sortable，
    // 避免同一个容器上叠加多个实例导致拖拽被重复处理
    categoriesList.dataset.tmSortableBound = '1';
    new Sortable(categoriesList, {
      animation: 150,
      group: 'nested',
      fallbackOnBody: true,
      swapThreshold: 0.65,
      onStart: function (evt) {
        console.log('Category drag started:', evt.item.dataset.id);
      },
      onEnd: function (evt) {
        const itemEl = evt.item;
        const newIndex = evt.newIndex;
        const bookmarkId = itemEl.dataset.id;
        const newParentId = evt.to.closest('li') ? evt.to.closest('li').dataset.id : '1';

        console.log('Category moved:', {
          bookmarkId: bookmarkId,
          newParentId: newParentId,
          oldIndex: evt.oldIndex,
          newIndex: newIndex,
          fromList: evt.from.id,
          toList: evt.to.id
        });

        if (evt.oldIndex !== evt.newIndex || evt.from !== evt.to) {
          // [书签移动增强] 侧边栏拖拽只做同级排序，不改父级（null = 父级不变）
          moveBookmark(bookmarkId, null, newIndex);
        }
      }
    });

    const folders = categoriesList.querySelectorAll('li ul');
    folders.forEach((folder, index) => {
      new Sortable(folder, {
        group: 'nested',
        animation: 150,
        fallbackOnBody: true,
        swapThreshold: 0.65,
        onStart: function (evt) {
          console.log('Subfolder drag started:', evt.item.dataset.id);
        },
        onEnd: function (evt) {
          const itemEl = evt.item;
          const newIndex = evt.newIndex;
          const bookmarkId = itemEl.dataset.id;
          const newParentId = evt.to.closest('li') ? evt.to.closest('li').dataset.id : '1';

          console.log('Subfolder item moved:', {
            bookmarkId: bookmarkId,
            newParentId: newParentId,
            oldIndex: evt.oldIndex,
            newIndex: newIndex,
            fromList: evt.from.id,
            toList: evt.to.id
          });

          if (evt.oldIndex !== evt.newIndex || evt.from !== evt.to) {
            // [书签移动增强] 同上：只排序，不改父级
            moveBookmark(bookmarkId, null, newIndex);
          }
        }
      });
    });
  } else {
    console.error('Categories list element not found');
  }
}

function moveBookmark(itemId, newParentId, newIndex) {
  return new Promise((resolve, reject) => {
    // [书签移动增强] 原来这里只传了 index，所以跨文件夹拖拽不会真正移动，
    // 只是在自己原来的文件夹里换了个位置。这里先查出书签当前的 parentId，
    // 只有父文件夹变化时，才把 parentId 一起传给 chrome.bookmarks.move。
    chrome.bookmarks.get(itemId, (nodes) => {
      if (chrome.runtime.lastError || !nodes || !nodes[0]) {
        reject(chrome.runtime.lastError || new Error('Bookmark not found'));
        return;
      }

      const currentParentId = nodes[0].parentId;
      const targetIndex = typeof newIndex === 'number' && newIndex >= 0 ? newIndex : 0;
      const moveInfo = { index: targetIndex };
      const parentChanged = newParentId && newParentId !== currentParentId;

      if (parentChanged) {
        moveInfo.parentId = newParentId;
      }

      chrome.bookmarks.move(itemId, moveInfo, (result) => {
        if (chrome.runtime.lastError) {
          console.error('Error moving bookmark:', chrome.runtime.lastError);
          reject(chrome.runtime.lastError);
          return;
        }

        // 失效相关文件夹缓存，保证下次渲染拿到最新数据
        bookmarksCache.delete(currentParentId);
        if (parentChanged) {
          bookmarksCache.delete(newParentId);
        }

        console.log(`Bookmark ${itemId} moved to ${parentChanged ? newParentId : currentParentId} at index ${result.index}`);

        if (!parentChanged) {
          updateAffectedBookmarks(currentParentId, itemId, result.index)
            .then(() => resolve(result))
            .catch((error) => {
              // 侧边栏排序时元素不在主区域列表中，这里不作为失败处理
              console.warn('[moveBookmark] UI 未同步（移动本身已成功）:', error);
              resolve(result);
            });
        } else {
          resolve(result);
        }
      });
    });
  });
}

function updateAffectedBookmarks(parentId, movedItemId, newIndex) {
  return new Promise((resolve, reject) => {
    const bookmarksList = document.getElementById('bookmarks-list');
    const bookmarkElements = Array.from(bookmarksList.children);
    const movedElement = bookmarksList.querySelector(`[data-id="${movedItemId}"]`);
    
    if (!movedElement) {
      console.error('Moved element not found');
      reject(new Error('Moved element not found'));
      return;
    }

    const oldIndex = bookmarkElements.indexOf(movedElement);
    
    // 如置没有变化，不需要更新
    if (oldIndex === newIndex) {
      resolve();
      return;
    }

    // 移动元素到新位置
    if (newIndex >= bookmarkElements.length) {
      bookmarksList.appendChild(movedElement);
    } else {
      bookmarksList.insertBefore(movedElement, bookmarksList.children[newIndex]);
    }

    // 更新所有书签的索引
    bookmarkElements.forEach((element, index) => {
      element.dataset.index = index.toString();
    });

    // 更新本地缓存
    bookmarkOrderCache[parentId] = bookmarkElements.map(el => el.dataset.id);

    highlightBookmark(movedItemId);
    console.log(`UI updated: Bookmark ${movedItemId} moved from ${oldIndex} to ${newIndex}`);
    resolve();
  });
}

function highlightBookmark(itemId) {
  const bookmarkElement = document.querySelector(`[data-id="${itemId}"]`);
  if (bookmarkElement) {
    bookmarkElement.style.transition = 'background-color 0.5s ease';
    bookmarkElement.style.backgroundColor = '#ffff99';
    setTimeout(() => {
      bookmarkElement.style.backgroundColor = '';
    }, 1000);
  }
}

// 修改 displayBookmarkCategories 函数，添加清理逻辑
function displayBookmarkCategories(bookmarkNodes, level, parentUl, parentId) {
  const categoriesList = parentUl || document.getElementById('categories-list');

  // 如果是根级调用，先清空现有内容
  if (!parentUl) {
    categoriesList.innerHTML = '';
  }

  if (parentId === '1') {
    categoriesList.style.display = 'block';
  }

  bookmarkNodes.forEach(function (bookmark) {
    // [书签同步增强] 原来这里要求 children.length > 0，
    // 导致"刚新建的空文件夹"永远不会出现在侧边栏。现在只要节点是文件夹就渲染。
    if (bookmark.children) {
      let li = document.createElement('li');
      li.className = 'cursor-pointer p-2 hover:bg-emerald-500 rounded-lg flex items-center folder-item';
      li.style.paddingLeft = `${(level * 20) + 8}px`;
      li.dataset.title = bookmark.title;
      li.dataset.id = bookmark.id;

      let span = document.createElement('span');
      span.textContent = bookmark.title;

      const folderIcon = document.createElement('span');
      folderIcon.className = 'material-icons mr-2';
      folderIcon.innerHTML = ICONS.folder;
      li.insertBefore(folderIcon, li.firstChild);

      const hasSubfolders = bookmark.children.some(child => child.children);
      let arrowIcon;
      if (hasSubfolders) {
        arrowIcon = document.createElement('span');
        arrowIcon.className = 'material-icons ml-auto';
        arrowIcon.innerHTML = ICONS.chevron_right;
        li.appendChild(arrowIcon);
      }

      let sublist = document.createElement('ul');
      sublist.className = 'pl-4 space-y-2';
      sublist.style.display = 'none';

      li.addEventListener('click', function (event) {
        event.stopPropagation();
        // [书签移动增强] 拖拽落点在侧边栏文件夹时，忽略紧随其后的点击
        if (Date.now() < suppressClickUntil) return;
        if (hasSubfolders) {
          let isExpanded = sublist.style.display === 'block';
          sublist.style.display = isExpanded ? 'none' : 'block';
          if (arrowIcon) {
            arrowIcon.innerHTML = isExpanded ? ICONS.chevron_right : ICONS.expand_less;
          }
        }

        document.querySelectorAll('#categories-list li').forEach(function (item) {
          item.classList.remove('bg-emerald-500');
        });
        li.classList.add('bg-emerald-500');

        updateBookmarksDisplay(bookmark.id);
      });

      li.appendChild(span);
      categoriesList.appendChild(li);
      categoriesList.appendChild(sublist);

      displayBookmarkCategories(bookmark.children, level + 1, sublist, bookmark.id);
    }
  });

  setupSortable();
}

// 添加一个获取文件夹内书签数量的函数
function getFolderBookmarkCount(folderId) {
  return new Promise((resolve) => {
    let count = 0;

    function countBookmarks(bookmarkNodes) {
      bookmarkNodes.forEach(node => {
        if (node.url) {
          count++;
        }
        if (node.children) {
          countBookmarks(node.children);
        }
      });
    }

    chrome.bookmarks.getChildren(folderId, (children) => {
      if (chrome.runtime.lastError) {
        resolve(0);
        return;
      }
      countBookmarks(children);
      resolve(count);
    });
  });
}
// 新增辅助函数
async function isDefaultFolder(folderId) {
  if (!folderId) return false;

  const data = await chrome.storage.sync.get('defaultFolders');
  const defaultFolders = data.defaultFolders?.items || [];
  return defaultFolders.some(folder => folder.id === folderId);
}
// 创建文件夹上下文菜单
function createBookmarkFolderContextMenu() {
  console.log('Creating folder context menu');

  // 移除任何已存在的上下文菜单
  const existingMenu = document.querySelector('.bookmark-folder-context-menu');
  if (existingMenu) {
    existingMenu.remove();
  }

  const menu = document.createElement('div');
  menu.className = 'bookmark-folder-context-menu custom-context-menu';
  document.body.appendChild(menu);

  // 异步创建菜单项
  createMenuItems(menu).catch(error => {
    console.error('Error creating menu items:', error);
  });

  return menu;
}

async function createMenuItems(menu) {  
  console.log('=== Creating Menu Items ===');
  console.log('Current bookmark folder:', currentBookmarkFolder);
  
  // 清空现有菜单项
  menu.innerHTML = '';

  // 每次创建菜单时重新检查当前文件夹的状态
  let isDefault = false;
  if (currentBookmarkFolder?.dataset?.id) {
    try {
      // 确保在获取状态前等待 chrome.storage.sync.get 完成
      const data = await chrome.storage.sync.get('defaultFolders');
      const defaultFolders = data.defaultFolders?.items || [];
      isDefault = defaultFolders.some(folder => folder.id === currentBookmarkFolder.dataset.id);
      
      console.log('Folder status check:', {
        folderId: currentBookmarkFolder.dataset.id,
        isDefault: isDefault,
        defaultFolders: defaultFolders,
        folderTitle: currentBookmarkFolder.querySelector('.card-title')?.textContent
      });
    } catch (error) {
      console.error('Error checking default folder status:', error);
      isDefault = false;
    }
  }

  const menuItems = [
    { 
      text: getLocalizedMessage('openAllBookmarks'),
      icon: 'open_in_new',  
      action: () => {
        if (currentBookmarkFolder) {
          const folderId = currentBookmarkFolder.dataset.id;
          const folderTitle = currentBookmarkFolder.querySelector('.card-title').textContent;
          
          chrome.bookmarks.getChildren(folderId, (bookmarks) => {
            // 过滤出有效的书签URL
            const validUrls = bookmarks
              .filter(bookmark => bookmark.url)
              .map(bookmark => bookmark.url);

            if (validUrls.length > 0) {
              // 使用 chrome.runtime.sendMessage 发送消息给后台脚本
              chrome.runtime.sendMessage({
                action: 'openMultipleTabsAndGroup',
                urls: validUrls,
                groupName: folderTitle // 使用文件夹名称作为标签组名称
              }, (response) => {
                if (response.success) {
                  console.log('Bookmarks opened in new tab group');
                } else {
                  console.error('Error opening bookmarks:', response.error);
                }
              });
            }
          });
        }
      }
    },
    // 原有的菜单项
    { text: getLocalizedMessage('rename'), icon: 'edit', action: () => currentBookmarkFolder && openEditBookmarkFolderDialog(currentBookmarkFolder) },
    // [v1.253] 主页文件夹填充色标注（仅显示层）
    {
      text: getLocalizedMessage('markFolderColor'),
      icon: 'palette',
      className: 'tm-menu-item-folder-tint',
      action: () => {
        const folder = currentBookmarkFolder;
        if (!folder) return;
        toggleFolderColorPalette(menu, folder);
      }
    },
    // [书签移动增强] 文件夹本身也可以移动到别的文件夹
    {
      text: getLocalizedMessage('moveToFolder'),
      icon: 'drive_file_move',
      action: () => {
        if (!currentBookmarkFolder) return;
        openMoveToFolderDialog({
          id: currentBookmarkFolder.dataset.id,
          title: currentBookmarkFolder.dataset.title || currentBookmarkFolder.querySelector('.card-title')?.textContent || '',
          type: 'folder'
        });
      }
    },
    { text: getLocalizedMessage('delete'), icon: 'delete', action: () => {
      if (currentBookmarkFolder) {
        const folderId = currentBookmarkFolder.dataset.id;
        const folderTitle = currentBookmarkFolder.querySelector('.card-title').textContent;
        const parentId = currentBookmarkFolder.dataset.parentId || '1';
        
        showConfirmDialog(chrome.i18n.getMessage("confirmDeleteFolder", [`<strong>${folderTitle}</strong>`]), async () => {
          try {
            await chrome.bookmarks.removeTree(folderId);
            
            // 1. 立即从 UI 中移除文件夹卡片
            const folderCard = document.querySelector(`.bookmark-folder[data-id="${folderId}"]`);
            if (folderCard) {
              folderCard.remove();
            }
            
            // 2. 从侧边栏中移除对应的文件夹及其所有子文件夹
            const sidebarFolder = document.querySelector(`#categories-list li[data-id="${folderId}"]`);
            if (sidebarFolder) {
              // 获取并移除所有子文件夹
              const subFolders = sidebarFolder.querySelectorAll('ul');
              subFolders.forEach(ul => ul.remove());
              sidebarFolder.remove();
            }

            // 3. 清除相关缓存
            if (bookmarksCache.data.has(folderId)) {
              bookmarksCache.delete(folderId);
            }
            if (bookmarksCache.data.has(parentId)) {
              bookmarksCache.delete(parentId);
            }
            
            // 4. 显示删除成功的 toast 消息
            Utilities.showToast(getLocalizedMessage('deleteSuccess'));

            // 5. 如果删除的是当前显示的文件夹，则返回上一级并重新加载
            const bookmarksList = document.getElementById('bookmarks-list');
            if (bookmarksList.dataset.parentId === folderId) {
              await updateBookmarksDisplay(parentId);
              updateFolderName(parentId);
              selectSidebarFolder(parentId);
            }

            // 6. 重新加载父文件夹的内容
            const parentFolder = document.querySelector(`.bookmark-folder[data-id="${parentId}"]`);
            if (parentFolder) {
              await updateBookmarksDisplay(parentId);
            }

          } catch (error) {
            console.error('Error deleting folder:', error);
            Utilities.showToast(getLocalizedMessage('deleteFolderError'));
          }
        });
      }
    }},
    {
      // 根据当前状态设置文本
      text: isDefault ? getLocalizedMessage('removeFromDefaultFolders') : getLocalizedMessage('addToDefaultFolders'),
      icon: isDefault ? 'keep_off' : 'keep',
      action: async () => {
        const folder = currentBookmarkFolder;
        console.log('Toggle default folder action triggered:', {
          folder: folder,
          folderId: folder?.dataset?.id,
          currentIsDefault: isDefault
        });

        if (!folder?.dataset?.id) {
          console.error('No valid folder selected');
          return;
        }

        await toggleDefaultFolder(folder);
        
        // 重新获取当前状态
        const data = await chrome.storage.sync.get('defaultFolders');
        const defaultFolders = data.defaultFolders?.items || [];
        const newIsDefault = defaultFolders.some(f => f.id === folder.dataset.id);
        
        console.log('Menu item status update:', {
          oldState: isDefault,
          newState: newIsDefault,
          folderId: folder.dataset.id,
          defaultFolders: defaultFolders
        });

        const menuItem = menu.querySelector(`[data-action="toggleDefault"]`);
        if (menuItem) {
          const newText = getLocalizedMessage(newIsDefault ? 'removeFromDefaultFolders' : 'addToDefaultFolders');
          console.log('Updating menu item text to:', newText);
          
          menuItem.querySelector('.text').textContent = newText;
          const iconElement = menuItem.querySelector('.icon-svg');
          if (iconElement) {
            iconElement.innerHTML = ICONS[newIsDefault ? 'keep_off' : 'keep'];
          }
        }
      }
    }
  ];

  // 创建菜单项
  menuItems.forEach((item, index) => {
    console.log(`Creating menu item ${index}:`, {
      text: item.text,
      icon: item.icon
    });
    const menuItem = document.createElement('div');
    menuItem.className = 'custom-context-menu-item';
    
    if (item.icon === 'keep' || item.icon === 'keep_off') {
      menuItem.dataset.action = 'toggleDefault';
    }
    
    const icon = document.createElement('span');
    icon.className = 'icon-svg';
    icon.innerHTML = ICONS[item.icon];
    if (item.icon === 'keep' || item.icon === 'keep_off') {
      icon.classList.toggle('selected', isDefault);
    }
    
    const text = document.createElement('span');
    text.className = 'text';
    text.textContent = item.text;

    menuItem.appendChild(icon);
    menuItem.appendChild(text);
    menuItem.addEventListener('click', async (e) => {
      e.stopPropagation();
      await item.action();
      setTimeout(() => {
      menu.style.display = 'none';
      }, 100);
    });

    menu.appendChild(menuItem);
  });
}


// 添加文件夹相关的全局变量
// Add event listeners or logic that uses these variables
document.addEventListener('DOMContentLoaded', () => {
  // Example initialization logic
  bookmarkFolderContextMenu = document.querySelector('#bookmark-folder-context-menu');
  currentBookmarkFolder = document.querySelector('.bookmark-folder.active');

  // Ensure these elements exist before using them
  if (bookmarkFolderContextMenu && currentBookmarkFolder) {
    // Add your event listeners or logic here
  }
});


function openEditBookmarkFolderDialog(folderElement) {
  const folderId = folderElement.dataset.id;
  const folderTitle = folderElement.querySelector('.card-title').textContent;

  const editCategoryNameInput = document.getElementById('edit-category-name');
  const editCategoryDialog = document.getElementById('edit-category-dialog');
  const editCategoryForm = document.getElementById('edit-category-form');

  editCategoryNameInput.value = folderTitle;
  editCategoryDialog.style.display = 'block';

  editCategoryForm.onsubmit = function (event) {
    event.preventDefault();
    const newTitle = editCategoryNameInput.value;
    chrome.bookmarks.update(folderId, { title: newTitle }, function () {
      console.log('Bookmark updated:', folderId, newTitle);
      updateCategoryUI(folderId, newTitle);
      updateFolderName(folderId);
      editCategoryDialog.style.display = 'none';
    });
  };
}

function updateCategoryUI(folderId, newTitle) {
  // 更新侧边栏中的文件夹名称
  const sidebarItem = document.querySelector(`#categories-list li[data-id="${folderId}"]`);
  if (sidebarItem) {
    // 更新文本内容
    const textSpan = sidebarItem.querySelector('span:not(.material-icons)');
    if (textSpan) {
      textSpan.textContent = newTitle;
    }

    // 更新 data-title 属性
    sidebarItem.setAttribute('data-title', newTitle);

    // 更新样式
    sidebarItem.classList.add('updated-folder');
    setTimeout(() => {
      sidebarItem.classList.remove('updated-folder');
    }, 2000); // 2秒后移除高亮效果
  }

  // 更新面包屑导航
  updateFolderName(folderId);

  // 更新文件夹卡片（如果在当前视图中）
  const folderCard = document.querySelector(`.bookmark-folder[data-id="${folderId}"]`);
  if (folderCard) {
    const titleElement = folderCard.querySelector('.card-title');
    if (titleElement) {
      titleElement.textContent = newTitle;
    }
  }
}


function showFolder(folderId) {
  // 显示侧边栏的文件夹
  const sidebarFolderElement = document.querySelector(`#categories-list li[data-id="${folderId}"]`);
  if (sidebarFolderElement) {
    sidebarFolderElement.style.display = '';
    // 如果文夹之前是展开的，显示其子列表
    const sublist = sidebarFolderElement.nextElementSibling;
    if (sublist && sublist.tagName === 'UL') {
      sublist.style.display = '';

    }
  } else {
    console.log('Sidebar folder element not found');
  }

  // 显示内容区域中的文件夹内容（如果当前显示的是该文夹的内容）
  const bookmarksList = document.getElementById('bookmarks-list');
  if (bookmarksList.dataset.parentId === folderId) {
    bookmarksList.style.display = '';

  }

  // 显示文件夹卡片
  const folderCard = document.querySelector(`.bookmark-folder[data-id="${folderId}"]`);
  if (folderCard) {
    folderCard.style.display = '';

  } else {
    console.log('Folder card not found');
  }
}

function setDefaultBookmark(bookmarkId) {

  localStorage.setItem('defaultBookmarkId', bookmarkId);
  updateDefaultBookmarkIndicator();
  selectSidebarFolder(bookmarkId);


  // 刷新 bookmarks-container
  updateBookmarksDisplay(bookmarkId);

  // 更新侧边栏中的默认书签指示和选中状态
  updateSidebarDefaultBookmarkIndicator();

  // 通知背景脚本更新默认书签ID
  chrome.runtime.sendMessage({ action: 'setDefaultBookmarkId', defaultBookmarkId: bookmarkId }, function (response) {
    if (response && response.success) {
      console.log('Background script has updated the defaultBookmarkId');
    }
  });
}

function updateSidebarDefaultBookmarkIndicator() {
  const defaultBookmarkId = localStorage.getItem('defaultBookmarkId');
  selectSidebarFolder(defaultBookmarkId);
  
  const allCategories = document.querySelectorAll('#categories-list li');
  allCategories.forEach(category => {
    const indicator = category.querySelector('.default-indicator');
    if (indicator) {
      indicator.remove();
    }
    if (category.dataset.id === defaultBookmarkId) {
      const defaultIndicator = document.createElement('span');
      defaultIndicator.className = 'default-indicator material-icons';
      defaultIndicator.textContent = 'star';
      defaultIndicator.title = getLocalizedMessage('homepage');
      category.appendChild(defaultIndicator);
    }
  });
}

// 添加局变量来存储本地缓存
let bookmarkOrderCache = {};

// 添加一函数来同步本地缓存和 Chrome 书签
function syncBookmarkOrder(parentId) {
  const cached = bookmarksCache.get(parentId);
  if (!cached) return;
  
  
  chrome.bookmarks.getChildren(parentId, (bookmarks) => {
    const chromeOrder = bookmarks.map(b => b.id);
    const cachedOrder = cached.bookmarks.map(b => b.id);
    
    if (JSON.stringify(chromeOrder) !== JSON.stringify(cachedOrder)) {
      // 更新缓存
      bookmarksCache.set(parentId, bookmarks);
      
      // 重新渲染当前页
      renderBookmarksPage({ bookmarks, totalCount: bookmarks.length }, 0);
    }
  });
}

// 添加一个定期同步函数
function startPeriodicSync() {
  setInterval(() => {
      const bookmarksList = document.getElementById('bookmarks-list');
      if (bookmarksList && bookmarksList.dataset.parentId) {
      const currentParentId = bookmarksList.dataset.parentId;
      try {
        syncBookmarkOrder(currentParentId);
      } catch (error) {
        console.error('Error during bookmark sync:', error);
      }
    }
  }, 30000); // 每30秒同步一次
}

let isRequestPending = false;

function setupSpecialLinks() {
  const specialLinks = document.querySelectorAll('.links-icons a, .settings-icon a');
  let isProcessingClick = false;

  specialLinks.forEach(link => {
    link.addEventListener('click', async function (e) {
      e.preventDefault();
      if (isProcessingClick) return;

      isProcessingClick = true;

      const href = this.getAttribute('href');
      let chromeUrl;
      switch (href) {
        case '#history':
          chromeUrl = 'chrome://history';
          break;
        case '#downloads':
          chromeUrl = 'chrome://downloads';
          break;
        case '#passwords':
          chromeUrl = 'chrome://settings/passwords';
          break;
        case '#extensions':
          chromeUrl = 'chrome://extensions';
          break;
        case '#settings':
          openSettingsModal();
          isProcessingClick = false;
          return;
        default:
          console.error('Unknown special link:', href);
          isProcessingClick = false;
          return;
      }

      try {
        // 直接使用 chrome.tabs.create 打开新标签页
        chrome.tabs.create({ url: chromeUrl }, (tab) => {
          if (chrome.runtime.lastError) {
            console.error('Failed to open tab:', chrome.runtime.lastError);
          }
        });
      } catch (error) {
        console.error('Error opening internal page:', error);
      } finally {
        setTimeout(() => {
          isProcessingClick = false;
        }, 1000);
      }
    });
  });
}

function updateDefaultBookmarkIndicator() {
  const defaultBookmarkId = localStorage.getItem('defaultBookmarkId');
  const allBookmarks = document.querySelectorAll('.bookmark-card, .bookmark-folder');
  allBookmarks.forEach(bookmark => {
    const indicator = bookmark.querySelector('.default-indicator');
    if (indicator) {
      indicator.remove();
    }
    if (bookmark.dataset.id === defaultBookmarkId) {
      const defaultIndicator = document.createElement('span');
      defaultIndicator.className = 'default-indicator material-icons';
      defaultIndicator.textContent = 'star';
      defaultIndicator.title = getLocalizedMessage('homepage');
      bookmark.appendChild(defaultIndicator);
    }
  });
}

function selectSidebarFolder(folderId) {
  const allFolders = document.querySelectorAll('#categories-list li');
  allFolders.forEach(folder => {
    folder.classList.remove('bg-emerald-500');
    if (folder.dataset.id === folderId) {
      folder.classList.add('bg-emerald-500');
    }
  });
}

// 确在 DOMContentLoaded 事件初始化上文菜单
document.addEventListener('DOMContentLoaded', function () {
  // ... 其他初始化代码 ...
  createBookmarkFolderContextMenu();
});




// 保留原有的DOMContentLoaded事件监听器，但移除其中的背景应用逻辑
document.addEventListener('DOMContentLoaded', function () {

  // 在页面加载完成后立即检查 folder-name 元素
  const folderNameElement = document.getElementById('folder-name');

  // 设置一个 MutationObserver 来监视 folder-name 元素的变化
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
    });
  });

  observer.observe(folderNameElement, { childList: true, subtree: true });

  function expandBookmarkTree(category) {
    let parent = category.parentElement;
    while (parent && parent.id !== 'categories-list') {
      if (parent.classList.contains('folder-item')) {
        const sublist = parent.nextElementSibling;
        if (sublist && sublist.tagName === 'UL') {
          sublist.style.display = 'block';
          const arrowIcon = parent.querySelector('.material-icons.ml-auto');
          if (arrowIcon) {
            arrowIcon.textContent = 'expand_less';
          }
        }
      }
      parent = parent.parentElement;
    }
  }

  function waitForFirstCategoryEdge(attemptsLeft) {
    waitForFirstCategory(attemptsLeft);
  }

  function findBookmarksByParentId(nodes, parentId) {
    if (!nodes) return [];
    let bookmarks = [];
    nodes.forEach(node => {
      if (node.parentId === parentId) {
        bookmarks.push(node);
      }
      if (node.children && node.children.length > 0) {
        bookmarks = bookmarks.concat(findBookmarksByParentId(node.children, parentId));
      }
    });
    return bookmarks;
  }


  function isEdgeBrowser() {
    return /Edg/.test(navigator.userAgent);
  }

  if (isEdgeBrowser()) {
    waitForFirstCategoryEdge(10);
  } else {
    waitForFirstCategory(10);
  }

  const toggleSidebarButton = document.getElementById('toggle-sidebar');
  const sidebarContainer = document.getElementById('sidebar-container');

  // 读保存的侧边栏状态
  const isSidebarCollapsed = localStorage.getItem('sidebarCollapsed') === 'true';

  // 初状
  function setSidebarState(isCollapsed) {
    if (isCollapsed) {
      sidebarContainer.classList.add('collapsed');
      toggleSidebarButton.textContent = '>';
      toggleSidebarButton.style.left = '2rem'; // 收起时的位置
    } else {
      sidebarContainer.classList.remove('collapsed');
      toggleSidebarButton.textContent = '<';
      toggleSidebarButton.style.left = '14.75rem'; // 展开时的位置
    }
  }

  // 应用初始状态
  setSidebarState(isSidebarCollapsed);

  // 切换侧边状态的函数
  function toggleSidebar() {
    const isCollapsed = sidebarContainer.classList.toggle('collapsed');
    setSidebarState(isCollapsed);
    localStorage.setItem('sidebarCollapsed', isCollapsed);
  }

  // 添加点击事件监听器
  toggleSidebarButton.addEventListener('click', toggleSidebar);

  document.addEventListener('click', function (event) {
    if (event.target.closest('#categories-list li')) {
      updateBookmarkCards();
    }
  });

  updateBookmarkCards();

  // 注释掉这个重复的createContextMenu函数定义，使用全局已经定义的函数
  /* function createContextMenu() {
    const menu = document.createElement('div');
    menu.className = 'custom-context-menu';
    document.body.appendChild(menu);
    // ... 其余函数内容 ...
  } */

  document.addEventListener('click', function () {
    // 延迟处理点击事件，让菜单项的点击事件先执行
    setTimeout(() => {
    if (contextMenu) {
      contextMenu.style.display = 'none';
        currentBookmark = null;
      }
      
      if (bookmarkFolderContextMenu) {
        bookmarkFolderContextMenu.style.display = 'none';
        currentBookmarkFolder = null;
      }
    }, 200);
  });

  const editDialog = document.getElementById('edit-dialog');
  const editForm = document.getElementById('edit-form');
  const editNameInput = document.getElementById('edit-name');
  const editUrlInput = document.getElementById('edit-url');
  const closeButton = document.querySelector('.close-button');
  const cancelButton = document.querySelector('.cancel-button');

  function openEditDialog(bookmark) {
    const bookmarkId = bookmark.id;
    const bookmarkTitle = bookmark.title;
    const bookmarkUrl = bookmark.url;

    document.getElementById('edit-name').value = bookmarkTitle;
    document.getElementById('edit-url').value = bookmarkUrl;

    const editDialog = document.getElementById('edit-dialog');
    editDialog.style.display = 'block';

    // 设置提交事件
    document.getElementById('edit-form').onsubmit = function (event) {
      event.preventDefault();
      const newTitle = document.getElementById('edit-name').value;
      const newUrl = document.getElementById('edit-url').value;
      chrome.bookmarks.update(bookmarkId, { title: newTitle, url: newUrl }, function () {
        editDialog.style.display = 'none';

        // 更新特定的书签卡片
        updateSpecificBookmarkCard(bookmarkId, newTitle, newUrl);
      });
    };

    // 添加取消按钮的事件监听
    document.querySelector('.cancel-button').addEventListener('click', function () {
      editDialog.style.display = 'none';
    });

    // 添加关闭按钮的事件监听
    document.querySelector('.close-button').addEventListener('click', function () {
      editDialog.style.display = 'none';
    });
  }

  function updateSpecificBookmarkCard(bookmarkId, newTitle, newUrl) {
    const bookmarkCard = document.querySelector(`.bookmark-card[data-id="${bookmarkId}"]`);
    if (bookmarkCard) {
      bookmarkCard.href = newUrl;
      bookmarkCard.querySelector('.card-title').textContent = newTitle;

      // 更新 favicon 和颜色
      const img = bookmarkCard.querySelector('img');
      updateBookmarkCardColors(bookmarkCard, newUrl, img);
    }
  }

  function updateBookmarkCardColors(bookmarkCard, newUrl, img) {
    // 清旧的缓存
    localStorage.removeItem(`bookmark-colors-${bookmarkCard.dataset.id}`);
    
    // 更新 favicon URL
    img.src = `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(newUrl)}&size=32&t=${Date.now()}`;
    
    img.onload = function () {
      const colors = getColors(img);
      applyColors(bookmarkCard, colors);
      localStorage.setItem(`bookmark-colors-${bookmarkCard.dataset.id}`, JSON.stringify(colors));
    };
    
    img.onerror = function () {
      const defaultColors = { primary: [200, 200, 200], secondary: [220, 220, 220] };
      applyColors(bookmarkCard, defaultColors);
      localStorage.setItem(`bookmark-colors-${bookmarkCard.dataset.id}`, JSON.stringify(defaultColors));
    };
  }

  closeButton.onclick = function () {
    editDialog.style.display = 'none';
  };

  cancelButton.onclick = function () {
    editDialog.style.display = 'none';
  };

  window.onclick = function (event) {
    if (event.target == editDialog) {
      editDialog.style.display = 'none';
    }
  };

  function findBookmarkNodeByTitle(nodes, title) {
    for (let node of nodes) {
      if (node.title === title) {
        return node;
      } else if (node.children) {
        const result = findBookmarkNodeByTitle(node.children, title);
        if (result) {
          return result;
        }
      }
    }
    return null;
  }



  // 调用 updateBookmarkCards
  updateBookmarkCards();

  function expandToBookmark(bookmarkId) {
    setTimeout(() => {
      const bookmarkElement = document.querySelector(`#categories-list li[data-id="${bookmarkId}"]`);
      if (bookmarkElement) {
        let parent = bookmarkElement.parentElement;
        while (parent && parent.id !== 'categories-list') {
          if (parent.classList.contains('folder-item')) {
            parent.classList.add('expanded');
            const sublist = parent.querySelector('ul');
            if (sublist) sublist.style.display = 'block';
          }
          parent = parent.parentElement;
        }
        bookmarkElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        bookmarkElement.style.animation = 'highlight 1s';
      }
    }, 100); // 给予一些 DOM 更新
  }

  function getFavicon(url, callback) {
    const domain = new URL(url).hostname;

    chrome.bookmarks.search({ url: url }, function (results) {
      if (results && results.length > 0) {
        const faviconURL = `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`;
        const img = new Image();
        img.onload = function () {
          callback(faviconURL);
        };
        img.onerror = function () {
          fetchFaviconOnline(domain, callback);
        };
        img.src = faviconURL;
      } else {
        fetchFaviconOnline(domain, callback);
      }
    });
  }

  function fetchFaviconOnline(domain, callback) {
    const faviconUrls = [
      `https://www.google.com/s2/favicons?domain=${domain}`,
    ];

    let faviconUrl = faviconUrls[0];
    const img = new Image();
    img.onload = function () {
      cacheFavicon(domain, faviconUrl);
      callback(faviconUrl);
    };
    img.onerror = function () {
      faviconUrls.shift();
      if (faviconUrls.length > 0) {
        faviconUrl = faviconUrls[0];
        img.src = faviconUrl;
      } else {
        callback('');
      }
    };
    img.src = faviconUrl;
  }

  function cacheFavicon(domain, faviconUrl) {
    const data = {};
    data[domain] = faviconUrl;
    chrome.storage.local.set(data);
  }

  let currentCategory = null;
  // 递归获取所有书签数量的函数
  const getAllBookmarksCount = async (folderId, maxDepth = 5) => {
    let count = 0;
    let depth = 0;

    async function countBookmarks(id, currentDepth) {
      if (currentDepth > maxDepth) return 0;

      return new Promise((resolve) => {
        chrome.bookmarks.getChildren(id, async (items) => {
          let localCount = 0;

          for (const item of items) {
            if (item.url && item.url.startsWith('http')) {
              localCount++;
            } else if (currentDepth < maxDepth) {
              localCount += await countBookmarks(item.id, currentDepth + 1);
            }
          }

          resolve(localCount);
        });
      });
    }

    count = await countBookmarks(folderId, depth);
    return count;
  };
  // 1. 批量创建标签页的函数
  function createTabsInBatches(urls, groupName, batchSize = 5, delay = 100) {
    return new Promise((resolve) => {
      const tabIds = [];
      let currentBatch = 0;

      function createBatch() {
        const batch = urls.slice(currentBatch, currentBatch + batchSize);
        if (batch.length === 0) {
          // 所有标签页创建完成后，创建标签组
          if (tabIds.length > 1) {
            chrome.tabs.group({ tabIds }, (groupId) => {
              chrome.tabGroups.update(groupId, {
                title: groupName,
                color: 'cyan'
              });
              resolve({ success: true });
            });
          } else {
            resolve({ success: true });
          }
          return;
        }

        // 创建这一批的标签页
        Promise.all(batch.map(url =>
          new Promise((resolve) => {
            chrome.tabs.create({ url, active: false }, (tab) => {
              if (tab) tabIds.push(tab.id);
              resolve();
            });
          })
        )).then(() => {
          currentBatch += batchSize;
          // 添加延迟以避免过快创建标签页
          setTimeout(createBatch, delay);
        });
      }

      createBatch();
    });
  }
  function createCategoryContextMenu() {
    const menu = document.createElement('div');
    menu.className = 'custom-context-menu';
    document.body.appendChild(menu);

    // 创建基本菜单项
    const createMenuItems = async (bookmarkCount) => {
      // 检查当前文件夹是否为默认文件夹
      let isDefault = false;
      if (currentCategory?.dataset?.id) {
        try {
          const data = await chrome.storage.sync.get('defaultFolders');
          const defaultFolders = data.defaultFolders?.items || [];
          isDefault = defaultFolders.some(folder => folder.id === currentCategory.dataset.id);
        } catch (error) {
          console.error('Error checking default folder status:', error);
        }
      }

      const menuItems = [
        {
          text: `${getLocalizedMessage('openAllBookmarks')} (${bookmarkCount})`,
          icon: 'open_in_new',
          action: () => {
            if (currentCategory) {
              const folderId = currentCategory.dataset.id;
              const folderTitle = currentCategory.dataset.title;

              // 递归获取所有书签 URL 的函数
              const getAllBookmarkUrls = async (folderId) => {
                return new Promise((resolve) => {
                  chrome.bookmarks.getChildren(folderId, async (items) => {
                    let urls = [];
                    for (const item of items) {
                      if (item.url) {
                        urls.push(item.url);
                      } else {
                        // 递归获取子文件夹的 URLs
                        const subUrls = await getAllBookmarkUrls(item.id);
                        urls = urls.concat(subUrls);
                      }
                    }
                    resolve(urls);
                  });
                });
              };

              // 获取并打开所有书签
              getAllBookmarkUrls(folderId).then(validUrls => {
                if (validUrls.length > 0) {
                  // 使用 background.js 中的优化函数
                  chrome.runtime.sendMessage({
                    action: 'openMultipleTabsAndGroup',
                    urls: validUrls,
                    groupName: folderTitle
                  }, (response) => {
                    if (response.success) {
                      console.log('Bookmarks opened in new tab group');
                    } else {
                      console.error('Error opening bookmarks:', response.error);
                    }
                  });
                }
              });
            }
          }
        },
        // 原有的菜单项保持不变
        { text: getLocalizedMessage('rename'), icon: 'edit' },
        { text: getLocalizedMessage('delete'), icon: 'delete' },
        { 
          text: isDefault ? getLocalizedMessage('removeFromDefaultFolders') : getLocalizedMessage('addToDefaultFolders'),
          icon: isDefault ? 'keep_off' : 'keep',
          action: async () => {
            if (!currentCategory?.dataset?.id) {
              console.error('No valid folder selected');
              return;
            }
            await toggleDefaultFolder(currentCategory);
          }
        }
      ];

      // 清空现有菜单项
      menu.innerHTML = '';

      // 创建菜单项的其余代码保持不变...
      menuItems.forEach(item => {
        const menuItem = document.createElement('div');
        menuItem.className = 'custom-context-menu-item';

        const icon = document.createElement('span');
        icon.className = 'material-icons';
        icon.innerHTML = ICONS[item.icon];
        icon.style.marginRight = '8px';
        icon.style.fontSize = '18px';

        const text = document.createElement('span');
        text.textContent = item.text;

        menuItem.appendChild(icon);
        menuItem.appendChild(text);

        menuItem.addEventListener('click', function () {
          if (item.action) {
            item.action();
          } else {
            switch (item.text) {
              case getLocalizedMessage('rename'):
                openEditCategoryDialog(currentCategory);
                break;
              case getLocalizedMessage('delete'):
                const categoryId = currentCategory.dataset.id;
                const categoryTitle = currentCategory.dataset.title;
                showConfirmDialog(chrome.i18n.getMessage("confirmDeleteFolder", [`<strong>${categoryTitle}</strong>`]), () => {
                  chrome.bookmarks.removeTree(categoryId, function () {
                    currentCategory.remove();
                    Utilities.showToast(getLocalizedMessage('categoryDeleted'));
                  });
                });
                break;
            }
          }
          menu.style.display = 'none';
        });

        menu.appendChild(menuItem);
      });
    };

    return {
      menu: menu,
      updateMenuItems: createMenuItems
    };
  }

  const categoryContextMenu = createCategoryContextMenu();

  document.addEventListener('contextmenu', function (event) {
    const targetCategory = event.target.closest('#categories-list li');
    if (targetCategory) {
      event.preventDefault();
      currentCategory = targetCategory;

      if (currentCategory) {
        const folderId = currentCategory.dataset.id;
        // 使用新的递归函数获取总书签数量
        getAllBookmarksCount(folderId).then(totalCount => {
          categoryContextMenu.updateMenuItems(totalCount);

          categoryContextMenu.menu.style.top = `${event.clientY}px`;
          categoryContextMenu.menu.style.left = `${event.clientX}px`;
          categoryContextMenu.menu.style.display = 'block';
        });
      }
    } else {
      categoryContextMenu.menu.style.display = 'none';
    }
  });

  document.addEventListener('click', function () {
    categoryContextMenu.menu.style.display = 'none';
  });

  const editCategoryDialog = document.getElementById('edit-category-dialog');
  const editCategoryForm = document.getElementById('edit-category-form');
  const editCategoryNameInput = document.getElementById('edit-category-name');
  const closeCategoryButton = document.querySelector('.close-category-button');
  const cancelCategoryButton = document.querySelector('.cancel-category-button');

  function openEditCategoryDialog(categoryElement) {
    const categoryId = categoryElement.dataset.id;
    const categoryTitle = categoryElement.dataset.title;

    editCategoryNameInput.value = categoryTitle;

    editCategoryDialog.style.display = 'block';

    editCategoryForm.onsubmit = function (event) {
      event.preventDefault();
      const updatedTitle = editCategoryNameInput.value;

      chrome.bookmarks.update(categoryId, {
        title: updatedTitle
      }, function (result) {
        updateCategoryUI(categoryElement, updatedTitle);
        editCategoryDialog.style.display = 'none';
      });
    };
  }

  function updateCategoryUI(categoryElement, newTitle) {
    // 更新侧边栏中的文件夹名称
    const sidebarItem = document.querySelector(`#categories-list li[data-id="${categoryElement.dataset.id}"]`);
    if (sidebarItem) {
      // 更新文本内容
      const textSpan = sidebarItem.querySelector('span:not(.material-icons)');
      if (textSpan) {
        textSpan.textContent = newTitle;
      }

      // 更新 data-title 属性
      sidebarItem.setAttribute('data-title', newTitle);

      // 更新样式
      sidebarItem.classList.add('updated-folder');
      setTimeout(() => {
        sidebarItem.classList.remove('updated-folder');
      }, 2000); // 2秒后移除高亮效果
    }

    // 更新面包屑导航
    updateFolderName(categoryElement.dataset.id);

    // 更新文件夹卡片（如果在当前视图中）
    const folderCard = document.querySelector(`.bookmark-folder[data-id="${categoryElement.dataset.id}"]`);
    if (folderCard) {
      const titleElement = folderCard.querySelector('.card-title');
      if (titleElement) {
        titleElement.textContent = newTitle;
      }
    }
  }

  closeCategoryButton.onclick = function () {
    editCategoryDialog.style.display = 'none';
  };

  cancelCategoryButton.onclick = function () {
    editCategoryDialog.style.display = 'none';
  };

  window.onclick = function (event) {
    if (event.target == editCategoryDialog) {
      editCategoryDialog.style.display = 'none';
    }
  };

  function updateBookmarksDisplay(parentId, movedItemId, newIndex) {
    return new Promise((resolve, reject) => {
      // 首先检查缓存
      const cached = bookmarksCache.get(parentId);
      if (cached && !movedItemId) {
        // 如果有缓存且不是移动操作，直接使用缓存数据
        console.log('Using cached bookmarks for:', parentId);
        displayBookmarks({ id: parentId, children: cached.bookmarks });
        resolve();
        return;
      }

      // 如果没有缓存或是移动操作，从 Chrome API 获取数据
      chrome.bookmarks.getChildren(parentId, (bookmarks) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }

        const bookmarksList = document.getElementById('bookmarks-list');
        const bookmarksContainer = document.querySelector('.bookmarks-container');

        // 先隐藏容器
        bookmarksContainer.style.opacity = '0';
        bookmarksContainer.style.transform = 'translateY(20px)';

        // 更新缓存
        bookmarksCache.set(parentId, bookmarks);

        // 更新本地排序缓存
        bookmarkOrderCache[parentId] = bookmarks.map(b => b.id);

        // 清空现有书签
        bookmarksList.innerHTML = '';

        // 添加新的书签
        bookmarks.forEach((bookmark, index) => {
          const bookmarkElement = bookmark.url ? 
            createBookmarkCard(bookmark, index) : 
            createFolderCard(bookmark, index);
          bookmarksList.appendChild(bookmarkElement);
        });

        bookmarksList.dataset.parentId = parentId;

        if (movedItemId) {
          highlightBookmark(movedItemId);
        }

        // 更新文件夹名称
        updateFolderName(parentId);

        // 使用 requestAnimationFrame 来确保 DOM 更新后再显示容器
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            bookmarksContainer.style.opacity = '1';
            bookmarksContainer.style.transform = 'translateY(0)';
          });
        });

        resolve();
      });
    });
  }

  const tabsContainer = document.getElementById('tabs-container');
  const tabs = document.querySelectorAll('.tab');
  const defaultSearchEngine = localStorage.getItem('selectedSearchEngine') || 'Google';

  // 在文件的适当位置（可能在 DOMContentLoaded 事件监听器内）添加这个标志
  let isChangingSearchEngine = false;

  // 将 getSearchUrl 函数移到文件前面，在事件监听器之前定义
  function getSearchUrl(engine, query) {
    const allEngines = SearchEngineManager.getAllEngines();
    const engineConfig = allEngines.find(e => {
      // 匹配引擎名称或别名
      return e.name.toLowerCase() === engine.toLowerCase() || 
             (e.aliases && e.aliases.some(alias => alias.toLowerCase() === engine.toLowerCase()));
    });

    if (!engineConfig) {
      // 如果找不到对应的引擎配置,使用默认引擎
      const defaultEngine = SearchEngineManager.getDefaultEngine();
      return defaultEngine.url + encodeURIComponent(query);
    }

    // 确保 URL 中包含查询参数占位符
    const url = engineConfig.url.includes('%s') ? 
      engineConfig.url.replace('%s', encodeURIComponent(query)) :
      engineConfig.url + encodeURIComponent(query);

    return url;
  }



  tabs.forEach(tab => {
    tab.setAttribute('tabindex', '0');

    tab.addEventListener('click', function () {
        const selectedEngine = this.getAttribute('data-engine');
        const searchInput = document.querySelector('.search-input');
        const searchQuery = searchInput.value.trim();
        
        // 移除所有标签的激活状态
        tabs.forEach(t => t.classList.remove('active'));
        // 为当前点击的标签添加激活状态
        this.classList.add('active');

        // 如果搜索框有内容，立即执行搜索
        if (searchQuery) {
            const searchUrl = getSearchUrl(selectedEngine, searchQuery);
            window.open(searchUrl, '_blank');
            hideSuggestions();
            
            // 使用 setTimeout 延迟恢复默认搜索引擎状态
            setTimeout(restoreDefaultSearchEngine, 300);
        }
    });
  });

  new Sortable(tabsContainer, {
    animation: 150,
    onEnd: function (evt) {
      const orderedEngines = Array.from(tabsContainer.children).map(tab => tab.getAttribute('data-engine'));
      localStorage.setItem('orderedSearchEngines', JSON.stringify(orderedEngines));
    }
  });

  const savedOrder = JSON.parse(localStorage.getItem('orderedSearchEngines'));
  if (savedOrder) {
    savedOrder.forEach(engineName => {
      const tab = Array.from(tabs).find(tab => tab.getAttribute('data-engine') === engineName);
      if (tab) {
        tabsContainer.appendChild(tab);
      }
    });
  }

  const searchForm = document.getElementById('search-form');
  const searchInput = document.querySelector('.search-input');
  const searchEngineIcon = document.getElementById('search-engine-icon');

  searchInput.addEventListener('focus', function () {
    searchForm.classList.add('focused');
    if (searchInput.value.trim() === '') {
      showDefaultSuggestions();
    } else {
      const suggestions = getSuggestions(searchInput.value.trim());
      showSuggestions(suggestions);
    }
  });

  searchInput.addEventListener('blur', () => {
    const searchForm = document.querySelector('.search-form');
    searchForm.classList.remove('focused');
    // 使用 setTimeout 来延迟隐藏建议列表，允许点击建议
    setTimeout(() => {
      if (!searchForm.contains(document.activeElement)) {
        hideSuggestions();
      }
    }, 200);
  });

  if (!searchForm || !searchInput || !tabsContainer || !searchEngineIcon) {
    return;
  }

  updateSubmitButtonState();



  function updateSubmitButtonState() {
    if (searchInput.value.trim() === '') {
      tabsContainer.style.display = 'none';
    } else {
      // 只有当搜索建议列表不为空时才显示 tabs-container
      if (searchSuggestions.children.length > 0) {
        tabsContainer.style.display = 'flex';
      } else {
        tabsContainer.style.display = 'none';
      }
    }
  }

  let isSearching = false;
  let searchQueue = [];

  function debounce(func, wait) {
    let timeout;
    return function(...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }

  const debouncedPerformSearch = debounce(performSearch, 300);

  // Modify the search form submit event listener
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault(); // Prevent default form submission
    performSearch(searchInput.value.trim());
  });

  function queueSearch() {
    const query = searchInput.value.trim();
    if (query === '') {
      return;
    }
    searchQueue.push(query);
    processSearchQueue();
  }

  function processSearchQueue() {
    if (isSearching || searchQueue.length === 0) {
      return;
    }
    
    const query = searchQueue.shift();
    debouncedPerformSearch(query);
  }
  // 修改 performSearch 函数
  function performSearch(query) {
    if (!query || typeof query !== 'string' || query.trim() === '') {
      return;
    }

    isSearching = true;

    // 获取当前激活的搜索引擎用于本次搜索
    const activeTab = document.querySelector('.tab.active');
    const currentEngine = activeTab ? activeTab.getAttribute('data-engine') : defaultSearchEngine;
    console.log('[Search] Current engine for search:', currentEngine);

    // 获取真正的默认搜索引擎
    const defaultEngine = localStorage.getItem('selectedSearchEngine') || 'google';
    let url = getSearchUrl(currentEngine, query);

    // 在打开新窗口之前先恢复默认搜索引擎
    requestAnimationFrame(() => {
      // 1. 恢复 tabs-container 中的默认选中状态
      const tabs = document.querySelectorAll('.tab');
      console.log('[Search] Found tabs:', tabs.length);

      // 清除所有临时标记
      tabs.forEach(tab => {
        delete tab.dataset.temporary;
        if (tab.getAttribute('data-engine').toLowerCase() === defaultEngine.toLowerCase()) {
          console.log('[Search] Setting active tab:', defaultEngine);
          tab.classList.add('active');
        } else {
          tab.classList.remove('active');
        }
      });

      // 根据设置决定打开方式
      chrome.storage.sync.get('openSearchInNewTab', (result) => {
        const openInNewTab = result.openSearchInNewTab !== false; // 默认为 true
        console.log('[Search] Opening URL:', url, 'in new tab:', openInNewTab);
        
        if (openInNewTab) {
          window.open(url, '_blank');
        } else {
          window.location.href = url;
        }
        
        hideSuggestions();
      });
    });

    setTimeout(() => {
      isSearching = false;
      processSearchQueue();
    }, 1000);
  }

  // 新增恢复默认搜索引擎的函数
  function restoreDefaultSearchEngine() {
    const defaultEngine = localStorage.getItem('selectedSearchEngine') || 'google';

    // 更新标签状态
    const tabs = document.querySelectorAll('.tab');
    tabs.forEach(tab => {
      if (tab.getAttribute('data-engine') === defaultEngine) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });

    // 更新搜索引擎图标
    updateSearchEngineIcon(defaultEngine);
  }


  // 修改 getSearchUrl 函数,使用 SearchEngineManager 中的配置
  function getSearchUrl(engine, query) {
    const allEngines = SearchEngineManager.getAllEngines();
    const engineConfig = allEngines.find(e => {
      // 匹配引擎名称或别名
      return e.name.toLowerCase() === engine.toLowerCase() ||
        (e.aliases && e.aliases.some(alias => alias.toLowerCase() === engine.toLowerCase()));
    });

    if (!engineConfig) {
      // 如果找不到对应的引擎配置,使用默认引擎
      const defaultEngine = SearchEngineManager.getDefaultEngine();
      return defaultEngine.url + encodeURIComponent(query);
    }

    // 确保 URL 中包含查询参数占位符
    const url = engineConfig.url.includes('%s') ? 
      engineConfig.url.replace('%s', encodeURIComponent(query)) :
      engineConfig.url + encodeURIComponent(query);

    return url;
  }

  // 动态调整 textarea 度的函数
  function adjustTextareaHeight() {
    const searchInput = document.querySelector('.search-input');
    if (!searchInput) return;

    searchInput.style.height = 'auto'; // 重置高度
    const lineHeight = parseInt(getComputedStyle(searchInput).lineHeight) || 21;
    const maxHeight = 3 * lineHeight; // 最多显示 3 行
    const newHeight = Math.min(searchInput.scrollHeight, maxHeight);
    searchInput.style.height = `${newHeight}px`;
  }

  // 在输入事件中调用调整高度的函数
  searchInput.addEventListener('input', adjustTextareaHeight);

  // 初始化时调整高度
  adjustTextareaHeight();
  

  const searchSuggestions = document.getElementById('search-suggestions');

  // 防抖函
  function debounce(func, wait) {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }
  async function getRecentHistory(limit = 100, maxPerDomain = 5) {
    return new Promise((resolve) => {
      chrome.history.search({ text: '', maxResults: limit * 20 }, (historyItems) => {
        const now = Date.now();
        const domainCounts = {};
        const uniqueItems = new Map();

        const recentHistory = historyItems
          // 映射并添加额外信息
          .map(item => {
            const url = new URL(item.url);
            const domain = url.hostname;
            return {
              text: item.title,
              url: item.url,
              domain: domain,
              type: 'history',
              relevance: 1,
              timestamp: item.lastVisitTime
            };
          })
          // 按时间排序（最近的优先）
          .sort((a, b) => b.timestamp - a.timestamp)
          // 去重（基于URL和标题）并限制每个域名的数量
          .filter(item => {
            const key = `${item.url}|${item.text}`;
            if (uniqueItems.has(key)) return false;
            
            domainCounts[item.domain] = (domainCounts[item.domain] || 0) + 1;
            if (domainCounts[item.domain] > maxPerDomain) return false;
            
            uniqueItems.set(key, item);
            return true;
          })
          // 应用时间衰减因子
          .map(item => {
            const daysSinceLastVisit = (now - item.timestamp) / (1000 * 60 * 60 * 24);
            item.relevance *= Math.exp(-daysSinceLastVisit / RELEVANCE_CONFIG.timeDecayHalfLife);
            return item;
          })
          // 再次排序，这次基于相关性（考虑了时间衰减）
          .sort((a, b) => b.relevance - a.relevance)
          // 限制结果数量
          .slice(0, limit);

        resolve(recentHistory);
      });
    });
  }
  // 在文件顶部定义 RELEVANCE_CONFIG
  const RELEVANCE_CONFIG = {
    titleExactMatchWeight: 6,
    urlExactMatchWeight: 1.5,
    titlePartialMatchWeight: 1.2,
    urlPartialMatchWeight: 0.3,
    timeDecayHalfLife: 60,
    fuzzyMatchThreshold: 0.6,
    fuzzyMatchWeight: 1.5,
    bookmarkRelevanceBoost: 1.2
  };
  function searchHistory(query, maxResults = 200) {
    return new Promise((resolve) => {
      const startTime = new Date().getTime() - (30 * 24 * 60 * 60 * 1000); // 搜索最近30天的历史
      chrome.history.search(
        { 
          text: query, 
          startTime: startTime,
          maxResults: maxResults 
        }, 
        (results) => {
          
          // 对历史记录进行去重
          const uniqueResults = Array.from(new Set(results.map(r => r.url)))
            .map(url => results.find(r => r.url === url));
          resolve(uniqueResults);
        }
      );
    });
  }
  // 获取搜索建议
  async function getSuggestions(query) {
    const maxHistoryResults = 200;
    const maxBookmarkResults = 50;
    const maxTotalSuggestions = 50;

    let suggestions = [{ text: query, type: 'search', relevance: Infinity }];

    // 获取设置
    const settings = await new Promise(resolve => {
      chrome.storage.sync.get(
        ['showHistorySuggestions', 'showBookmarkSuggestions'],
        resolve
      );
    });

    // 根据设置获取历史记录建议
    let historySuggestions = [];
    if (settings.showHistorySuggestions !== false) {
      const historyItems = await searchHistory(query, maxHistoryResults);
      historySuggestions = historyItems.map(item => ({
        text: item.title,
        url: item.url,
        type: 'history',
        relevance: calculateRelevance(query, item.title, item.url),
        timestamp: item.lastVisitTime
      }));
    }

    // 根据设置获取书签建议
    let bookmarkSuggestions = [];
    if (settings.showBookmarkSuggestions !== false) {
      const bookmarkItems = await new Promise(resolve => {
        chrome.bookmarks.search(query, resolve);
      });
      bookmarkSuggestions = bookmarkItems.slice(0, maxBookmarkResults).map(item => ({
        text: item.title,
        url: item.url,
        type: 'bookmark',
        relevance: calculateRelevance(query, item.title, item.url) * RELEVANCE_CONFIG.bookmarkRelevanceBoost
      }));
    }

    // 合并所有建议
    suggestions.push(
      ...historySuggestions,
      ...bookmarkSuggestions
    );

    // 对结果进行排序和去重
    const uniqueSuggestions = Array.from(new Set(suggestions.map(s => s.url)))
      .map(url => suggestions.find(s => s.url === url))
      .sort((a, b) => b.relevance - a.relevance);

    // 平衡和交替显示结果
    const balancedResults = await balanceResults(uniqueSuggestions, maxTotalSuggestions);

    return balancedResults;
  }

  function calculateRelevance(query, title, url) {
    // 基础设置
    const weights = {
      // 1. 提高完全匹配的权重，让精确结果更容易被找到
      exactTitleMatch: 200,    // 提高标题完全匹配权重
      exactUrlMatch: 150,      // 提高 URL 完全匹配权重

      // 2. 调整开头匹配权重，因为用户通常从开头输入
      titleStartsWith: 180,    // 提高标题开头匹配权重
      urlStartsWith: 150,      // 提高 URL 开头匹配权重

      // 3. 包含匹配权重适当调，避免干扰更精确的结果
      titleIncludes: 100,
      urlIncludes: 80,

      // 4. 提高分词匹配的权重，改善多关键词搜索体验
      wordMatch: 70,           // 提高分词匹配基础权重
      partialWordMatch: 40,    // 提高部分词匹配权重

      // 5. 保持模糊匹配权重较低，作为补充
      fuzzyMatch: 30
    };

    // 数据预处理
    const lowerQuery = query.toLowerCase().trim();
    const lowerTitle = (title || '').toLowerCase().trim();
    const lowerUrl = (url || '').toLowerCase().trim();
    const queryWords = lowerQuery.split(/\s+/);  // 将查询分词

    let score = 0;

    // 1. 完全匹配检查
    if (lowerTitle === lowerQuery) {
      score += weights.exactTitleMatch;
    }
    if (lowerUrl === lowerQuery) {
      score += weights.exactUrlMatch;
    }

    // 2. 开头匹配检查
    if (lowerTitle.startsWith(lowerQuery)) {
      score += weights.titleStartsWith;
    }
    if (lowerUrl.startsWith(lowerQuery)) {
      score += weights.urlStartsWith;
    }

    // 3. 包含匹配检查
    if (lowerTitle.includes(lowerQuery)) {
      score += weights.titleIncludes;
    }
    if (lowerUrl.includes(lowerQuery)) {
      score += weights.urlIncludes;
    }

    // 4. 分词匹配
    queryWords.forEach(word => {
      if (word.length > 1) {
        // 完整词匹配给予更高权重
        if (lowerTitle.includes(word)) {
          score += weights.wordMatch;
          // 词在开头给予额外加分
          if (lowerTitle.startsWith(word)) {
            score += weights.wordMatch * 0.3;
          }
        }
        if (lowerUrl.includes(word)) {
          score += weights.wordMatch * 0.6;  // URL 分词匹配权重适当提高
        }

        // 7. 添加部分词匹配逻辑
        const partialMatches = findPartialMatches(word, lowerTitle);
        if (partialMatches > 0) {
          score += weights.partialWordMatch * partialMatches * 0.5;
        }
      }
    });

    // 5. 模糊匹配（编辑距离）
    if (title) {
      const fuzzyScore = calculateFuzzyMatch(lowerQuery, lowerTitle);
      if (fuzzyScore > 0.85) {  // 提高相似度阈值
        score += weights.fuzzyMatch * Math.pow(fuzzyScore, 2); // 使用平方增加高相似度的权重
      }
    }


    // 6. 长度惩罚因子（避免过长的结果）
    const lengthPenalty = Math.max(1, Math.log2(lowerTitle.length / lowerQuery.length));
    score = score / lengthPenalty;

    // 7. 添加时间衰减因子（如果有时间戳）
    if (title && title.timestamp) {
      const daysOld = (Date.now() - title.timestamp) / (1000 * 60 * 60 * 24);
      const timeDecay = Math.exp(-daysOld / 60);  // 延长半衰期到 60 天
      score *= (0.7 + 0.3 * timeDecay);  // 保留基础分数的 70%
    }

    return Math.round(score * 100) / 100;
  }

  // 计算模糊匹配分数
  function calculateFuzzyMatch(query, text) {
    if (query.length === 0 || text.length === 0) return 0;
    if (query === text) return 1;

    const maxLength = Math.max(query.length, text.length);
    const distance = levenshteinDistance(query, text);
    return (maxLength - distance) / maxLength;
  }
  // 辅助函数：查找部分词匹配数量
  function findPartialMatches(word, text) {
    let count = 0;
    let pos = 0;
    while ((pos = text.indexOf(word.substring(0, Math.ceil(word.length * 0.7)), pos)) !== -1) {
      count++;
      pos += 1;
    }
    return count;
  }

  // Levenshtein 距离计算
  function levenshteinDistance(a, b) {
    const matrix = Array(b.length + 1).fill().map(() => Array(a.length + 1).fill(0));

    for (let i = 0; i <= a.length; i++) matrix[0][i] = i;
    for (let j = 0; j <= b.length; j++) matrix[j][0] = j;

    for (let j = 1; j <= b.length; j++) {
      for (let i = 1; i <= a.length; i++) {
        const substitutionCost = a[i - 1] === b[j - 1] ? 0 : 1;
        matrix[j][i] = Math.min(
          matrix[j][i - 1] + 1,                   // 删除
          matrix[j - 1][i] + 1,                   // 插入
          matrix[j - 1][i - 1] + substitutionCost // 替换
        );
      }
    }
    return matrix[b.length][a.length];
  }

  function updateSidebarDefaultBookmarkIndicator() {
    const defaultBookmarkId = localStorage.getItem('defaultBookmarkId');
    selectSidebarFolder(defaultBookmarkId);
    
    const allCategories = document.querySelectorAll('#categories-list li');
    allCategories.forEach(category => {
      const indicator = category.querySelector('.default-indicator');
      if (indicator) {
        indicator.remove();
      }
      if (category.dataset.id === defaultBookmarkId) {
        const defaultIndicator = document.createElement('span');
        defaultIndicator.className = 'default-indicator material-icons';
        defaultIndicator.textContent = 'star';
        defaultIndicator.title = getLocalizedMessage('homepage');
        category.appendChild(defaultIndicator);
      }
    });
  }

  function updateBookmarksDisplay(parentId, movedItemId, newIndex) {
    return new Promise((resolve, reject) => {
      // 首先检查缓存
      const cached = bookmarksCache.get(parentId);
      if (cached && !movedItemId) {
        // 如果有缓存且不是移动操作，直接使用缓存数据
        console.log('Using cached bookmarks for:', parentId);
        displayBookmarks({ id: parentId, children: cached.bookmarks });
        resolve();
        return;
      }

      // 如果没有缓存或是移动操作，从 Chrome API 获取数据
      chrome.bookmarks.getChildren(parentId, (bookmarks) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }

        const bookmarksList = document.getElementById('bookmarks-list');
        const bookmarksContainer = document.querySelector('.bookmarks-container');

        // 先隐藏容器
        bookmarksContainer.style.opacity = '0';
        bookmarksContainer.style.transform = 'translateY(20px)';

        // 更新缓存
        bookmarksCache.set(parentId, bookmarks);

        // 更新本地排序缓存
        bookmarkOrderCache[parentId] = bookmarks.map(b => b.id);

        // 清空现有书签
        bookmarksList.innerHTML = '';

        // 添加新的书签
        bookmarks.forEach((bookmark, index) => {
          const bookmarkElement = bookmark.url ? 
            createBookmarkCard(bookmark, index) : 
            createFolderCard(bookmark, index);
          bookmarksList.appendChild(bookmarkElement);
        });

        bookmarksList.dataset.parentId = parentId;

        if (movedItemId) {
          highlightBookmark(movedItemId);
        }

        // 更新文件夹名称
        updateFolderName(parentId);

        // 使用 requestAnimationFrame 来确保 DOM 更新后再显示容器
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            bookmarksContainer.style.opacity = '1';
            bookmarksContainer.style.transform = 'translateY(0)';
          });
        });

        resolve();
      });
    });
  }



  new Sortable(tabsContainer, {
    animation: 150,
    onEnd: function (evt) {
      const orderedEngines = Array.from(tabsContainer.children).map(tab => tab.getAttribute('data-engine'));
      localStorage.setItem('orderedSearchEngines', JSON.stringify(orderedEngines));
    }
  });


  searchInput.addEventListener('focus', function () {
    searchForm.classList.add('focused');
  });

  searchInput.addEventListener('blur', function () {
    searchForm.classList.remove('focused');
  });

  if (!searchForm || !searchInput || !tabsContainer || !searchEngineIcon) {
    return;
  }



  function updateSubmitButtonState() {
    if (searchInput.value.trim() === '') {
      tabsContainer.style.display = 'none';
    } else {
      // 只有当搜索建议列表不为空时才显示 tabs-container
      if (searchSuggestions.children.length > 0) {
        tabsContainer.style.display = 'flex';
      } else {
        tabsContainer.style.display = 'none';
      }
    }
  }



  function debounce(func, wait) {
    let timeout;
    return function(...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }


  function queueSearch() {
    const query = searchInput.value.trim();
    if (query === '') {
      return;
    }
    searchQueue.push(query);
    processSearchQueue();
  }

  function processSearchQueue() {
    if (isSearching || searchQueue.length === 0) {
      return;
    }
    
    const query = searchQueue.shift();
    debouncedPerformSearch(query);
  }

  function setDefaultSearchEngine(engine) {
    console.log('[Settings] Setting new default engine:', engine);
    defaultSearchEngine = engine;
    localStorage.setItem('selectedSearchEngine', engine);
  }

  // 修改 getSearchUrl 函数,使用 SearchEngineManager 中的配置
  function getSearchUrl(engine, query) {
    const allEngines = SearchEngineManager.getAllEngines();
    const engineConfig = allEngines.find(e => {
      // 匹配引擎名称或别名
      return e.name.toLowerCase() === engine.toLowerCase() ||
        (e.aliases && e.aliases.some(alias => alias.toLowerCase() === engine.toLowerCase()));
    });

    if (!engineConfig) {
      // 如果找不到对应的引擎配置,使用默认引擎
      const defaultEngine = SearchEngineManager.getDefaultEngine();
      return defaultEngine.url + encodeURIComponent(query);
    }

    // 确保 URL 中包含查询参数占位符
    const url = engineConfig.url.includes('%s') ? 
      engineConfig.url.replace('%s', encodeURIComponent(query)) :
      engineConfig.url + encodeURIComponent(query);

    return url;
  }



  // 防抖函
  function debounce(func, wait) {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }
  // 添加这个函数定义
  async function getBingSuggestions(query) {
    try {
      const response = await fetch(`https://api.bing.com/osjson.aspx?query=${encodeURIComponent(query)}`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      return data[1].map(suggestion => ({
        text: suggestion,
        type: 'bing_suggestion',
        relevance: 1
      }));
    } catch (error) {
      return []; // 返回空数组，以便在出错时程序可以继续运行
    }
  }
  async function getRecentHistory(limit = 100, maxPerDomain = 5) {
    return new Promise((resolve) => {
      chrome.history.search({ text: '', maxResults: limit * 20 }, (historyItems) => {
        const now = Date.now();
        const domainCounts = {};
        const uniqueItems = new Map();

        const recentHistory = historyItems
          // 映射并添加额外信息
          .map(item => {
            const url = new URL(item.url);
            const domain = url.hostname;
            return {
              text: item.title,
              url: item.url,
              domain: domain,
              type: 'history',
              relevance: 1,
              timestamp: item.lastVisitTime
            };
          })
          // 按时间排序（最近的优先）
          .sort((a, b) => b.timestamp - a.timestamp)
          // 去重（基于URL和标题）并限制每个域名的数量
          .filter(item => {
            const key = `${item.url}|${item.text}`;
            if (uniqueItems.has(key)) return false;
            
            domainCounts[item.domain] = (domainCounts[item.domain] || 0) + 1;
            if (domainCounts[item.domain] > maxPerDomain) return false;
            
            uniqueItems.set(key, item);
            return true;
          })
          // 应用时间衰减因子
          .map(item => {
            const daysSinceLastVisit = (now - item.timestamp) / (1000 * 60 * 60 * 24);
            item.relevance *= Math.exp(-daysSinceLastVisit / RELEVANCE_CONFIG.timeDecayHalfLife);
            return item;
          })
          // 再次排序，这次基于相关性（考虑了时间衰减）
          .sort((a, b) => b.relevance - a.relevance)
          // 限制结果数量
          .slice(0, limit);

        resolve(recentHistory);
      });
    });
  }

  function searchHistory(query, maxResults = 200) {
    return new Promise((resolve) => {
      const startTime = new Date().getTime() - (30 * 24 * 60 * 60 * 1000); // 搜索最近30天的历史
      chrome.history.search(
        { 
          text: query, 
          startTime: startTime,
          maxResults: maxResults 
        }, 
        (results) => {
          
          // 对历史记录进行去重
          const uniqueResults = Array.from(new Set(results.map(r => r.url)))
            .map(url => results.find(r => r.url === url));
          resolve(uniqueResults);
        }
      );
    });
  }
  // 获取搜索建议
  async function getSuggestions(query) {
    const maxHistoryResults = 200;
    const maxBookmarkResults = 50;
    const maxTotalSuggestions = 50;

    let suggestions = [{ text: query, type: 'search', relevance: Infinity }];

    // 获取设置
    const settings = await new Promise(resolve => {
      chrome.storage.sync.get(
        ['showHistorySuggestions', 'showBookmarkSuggestions'],
        resolve
      );
    });

    // 根据设置获取历史记录建议
    let historySuggestions = [];
    if (settings.showHistorySuggestions !== false) {
      const historyItems = await searchHistory(query, maxHistoryResults);
      historySuggestions = historyItems.map(item => ({
        text: item.title,
        url: item.url,
        type: 'history',
        relevance: calculateRelevance(query, item.title, item.url),
        timestamp: item.lastVisitTime
      }));
    }

    // 根据设置获取书签建议
    let bookmarkSuggestions = [];
    if (settings.showBookmarkSuggestions !== false) {
      const bookmarkItems = await new Promise(resolve => {
        chrome.bookmarks.search(query, resolve);
      });
      bookmarkSuggestions = bookmarkItems.slice(0, maxBookmarkResults).map(item => ({
        text: item.title,
        url: item.url,
        type: 'bookmark',
        relevance: calculateRelevance(query, item.title, item.url) * RELEVANCE_CONFIG.bookmarkRelevanceBoost
      }));
    }

    // 合并所有建议
    suggestions.push(
      ...historySuggestions,
      ...bookmarkSuggestions
    );

    // 对结果进行排序和去重
    const uniqueSuggestions = Array.from(new Set(suggestions.map(s => s.url)))
      .map(url => suggestions.find(s => s.url === url))
      .sort((a, b) => b.relevance - a.relevance);

    // 平衡和交替显示结果
    const balancedResults = await balanceResults(uniqueSuggestions, maxTotalSuggestions);

    return balancedResults;
  }

  function calculateRelevance(query, title, url) {
    // 基础设置
    const weights = {
      exactTitleMatch: 100,    // 标题完全匹配权重
      exactUrlMatch: 80,       // URL完全匹配权重
      titleStartsWith: 70,     // 标题开头匹配权重
      urlStartsWith: 60,       // URL开头匹配权重
      titleIncludes: 50,       // 标题包含匹配权重
      urlIncludes: 40,         // URL包含匹配权重
      wordMatch: 30,           // 分词匹配权重
      fuzzyMatch: 20           // 模糊匹配权重
    };

    // 数据预处理
    const lowerQuery = query.toLowerCase().trim();
    const lowerTitle = (title || '').toLowerCase().trim();
    const lowerUrl = (url || '').toLowerCase().trim();
    const queryWords = lowerQuery.split(/\s+/);  // 将查询分词

    let score = 0;

    // 1. 完全匹配检查
    if (lowerTitle === lowerQuery) {
      score += weights.exactTitleMatch;
    }
    if (lowerUrl === lowerQuery) {
      score += weights.exactUrlMatch;
    }

    // 2. 开头匹配检查
    if (lowerTitle.startsWith(lowerQuery)) {
      score += weights.titleStartsWith;
    }
    if (lowerUrl.startsWith(lowerQuery)) {
      score += weights.urlStartsWith;
    }

    // 3. 包含匹配检查
    if (lowerTitle.includes(lowerQuery)) {
      score += weights.titleIncludes;
    }
    if (lowerUrl.includes(lowerQuery)) {
      score += weights.urlIncludes;
    }

    // 4. 分词匹配
    queryWords.forEach(word => {
      if (word.length > 1) {  // 忽略单字符词
        if (lowerTitle.includes(word)) {
          score += weights.wordMatch;
        }
        if (lowerUrl.includes(word)) {
          score += weights.wordMatch / 2;  // URL分词匹配权重较低
        }
      }
    });

    // 5. 模糊匹配（编辑距离）
    if (title) {
      const fuzzyScore = calculateFuzzyMatch(lowerQuery, lowerTitle);
      if (fuzzyScore > 0.8) {  // 相似度阈值
        score += weights.fuzzyMatch * fuzzyScore;
      }
    }

    // 6. 长度惩罚因子（避免过长的结果）
    const lengthPenalty = Math.max(1, Math.log(lowerTitle.length / lowerQuery.length));
    score = score / lengthPenalty;

    // 7. 添加时间衰减因子（如果有时间戳）
    if (title && title.timestamp) {
      const daysOld = (Date.now() - title.timestamp) / (1000 * 60 * 60 * 24);
      const timeDecay = Math.exp(-daysOld / 30);  // 30天的半衰期
      score *= timeDecay;
    }

    return Math.round(score * 100) / 100;  // 保留两位小数
  }

  // 计算模糊匹配分数
  function calculateFuzzyMatch(query, text) {
    if (query.length === 0 || text.length === 0) return 0;
    if (query === text) return 1;

    const maxLength = Math.max(query.length, text.length);
    const distance = levenshteinDistance(query, text);
    return (maxLength - distance) / maxLength;
  }

  // Levenshtein 距离计算
  function levenshteinDistance(a, b) {
    const matrix = Array(b.length + 1).fill().map(() => Array(a.length + 1).fill(0));

    for (let i = 0; i <= a.length; i++) matrix[0][i] = i;
    for (let j = 0; j <= b.length; j++) matrix[j][0] = j;

    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        const substitutionCost = a[i - 1] === b[j - 1] ? 0 : 1;
        matrix[j][i] = Math.min(
          matrix[j][i - 1] + 1,                   // 删除
          matrix[j - 1][i] + 1,                   // 插入
          matrix[j - 1][i - 1] + substitutionCost // 替换
        );
      }
    }
    return matrix[b.length][a.length];
  }

  // Levenshtein 距离函数（如果之前没有定义的话）
  function levenshteinDistance(a, b) {
    const matrix = [];

    for (let i = 0; i <= b.length; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= a.length; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[b.length][a.length];
  }

  async function balanceResults(suggestions, maxResults) {
    const currentSuggestion = suggestions.filter(s => s.type === 'search');
    let bookmarks = suggestions.filter(s => s.type === 'bookmark');
    let histories = suggestions.filter(s => s.type === 'history');
    let bingSuggestions = suggestions.filter(s => s.type === 'bing_suggestion');

    // 应用时间衰减因子到历史记录
    const now = Date.now();
    histories = histories.map(h => {
      const daysSinceLastVisit = (now - h.timestamp) / (1000 * 60 * 60 * 24);
      if (daysSinceLastVisit < 7) { // 如果是最近7天内的记录
        h.relevance *= 1.5; // 为最近的记录提供额外的提升
      }
      h.relevance *= Math.exp(-daysSinceLastVisit / RELEVANCE_CONFIG.timeDecayHalfLife);
      return h;
    });

    // 为书签提供轻微的相关性提
    bookmarks = bookmarks.map(b => {
      b.relevance *= RELEVANCE_CONFIG.bookmarkRelevanceBoost;
      return b;
    });

    // 重新排序
    bookmarks.sort((a, b) => b.relevance - a.relevance);
    histories.sort((a, b) => b.relevance - a.relevance);
    bingSuggestions.sort((a, b) => b.relevance - a.relevance);

    const results = [...currentSuggestion];
    const maxEachType = Math.floor((maxResults - 1) / 4); // 现在我们有4种类型

    // 交替添加不同类型的建议
    for (let i = 0; i < maxEachType * 4; i++) {
      if (i % 4 === 0 && bookmarks.length > 0) {
        results.push(bookmarks.shift());
      } else if (i % 4 === 1 && histories.length > 0) {
        results.push(histories.shift());
      } else if (i % 4 === 2 && bingSuggestions.length > 0) {
        results.push(bingSuggestions.shift());
      } else if (histories.length > 0) {
        results.push(histories.shift());
      }
    }

    // 如果还有空间，添加剩余的最相关项
    while (results.length < maxResults && (bookmarks.length > 0 || histories.length > 0 || bingSuggestions.length > 0)) {
      if (bookmarks.length === 0) {
        if (histories.length === 0) {
          results.push(bingSuggestions.shift());
        } else if (bingSuggestions.length === 0) {
          results.push(histories.shift());
        } else {
          results.push(histories[0].relevance > bingSuggestions[0].relevance ? histories.shift() : bingSuggestions.shift());
        }
      } else if (histories.length === 0) {
        if (bookmarks.length === 0) {
          results.push(bingSuggestions.shift());
        } else if (bingSuggestions.length === 0) {
          results.push(bookmarks.shift());
        } else {
          results.push(bookmarks[0].relevance > bingSuggestions[0].relevance ? bookmarks.shift() : bingSuggestions.shift());
        }
      } else if (bingSuggestions.length === 0) {
        results.push(bookmarks[0].relevance > histories[0].relevance ? bookmarks.shift() : histories.shift());
      } else {
        const maxRelevance = Math.max(bookmarks[0].relevance, histories[0].relevance, bingSuggestions[0].relevance);
        if (maxRelevance === bookmarks[0].relevance) {
          results.push(bookmarks.shift());
        } else if (maxRelevance === histories[0].relevance) {
          results.push(histories.shift());
        } else {
          results.push(bingSuggestions.shift());
        }
      }
    }

    // 计算用户相关性
    const suggestionsWithUserRelevance = await calculateUserRelevance(results);

    // 重新排序，使用 userRelevance 而不是 relevance
    suggestionsWithUserRelevance.sort((a, b) => b.userRelevance - a.userRelevance);

    return suggestionsWithUserRelevance;
  }

  const USER_BEHAVIOR_KEY = 'userSearchBehavior';

  // 在文件顶部定义 MAX_BEHAVIOR_ENTRIES
  const MAX_BEHAVIOR_ENTRIES = 1000; // 你可以根据需要调整这个值

  // 获取用户行为数据
  async function getUserBehavior() {
    return new Promise((resolve) => {
      chrome.storage.local.get(USER_BEHAVIOR_KEY, (result) => {
        const behavior = result[USER_BEHAVIOR_KEY] || {};
        resolve(behavior); // 直接返回行为数据，不进行清理
      });
    });
  }

  // 保存用户行为数据
  async function saveUserBehavior(key, increment = 1) {
    const behavior = await getUserBehavior();
    const now = Date.now();

    if (!behavior[key]) {
      behavior[key] = { count: 0, lastUsed: now };
    }

    behavior[key].count += increment; // 增加计数
    behavior[key].lastUsed = now; // 更新最后用时间

    // 检查条目数并清理
    if (Object.keys(behavior).length > MAX_BEHAVIOR_ENTRIES) {
      const sortedEntries = Object.entries(behavior)
        .sort(([, a], [, b]) => a.lastUsed - b.lastUsed); // 按最后使用时间排序
      sortedEntries.slice(0, sortedEntries.length - MAX_BEHAVIOR_ENTRIES).forEach(([key]) => {
        delete behavior[key]; // 删除最旧的条目
      });
    }

    return new Promise((resolve) => {
      chrome.storage.local.set({ [USER_BEHAVIOR_KEY]: behavior }, resolve); // 直接保存行为数据
    });
  }

  // 计算用户相关性
  async function calculateUserRelevance(suggestions) {
    const behavior = await getUserBehavior();
    const now = Date.now();

    return suggestions.map(suggestion => {
      const key = suggestion.url || suggestion.text;
      const behaviorData = behavior[key];

      if (!behaviorData) return { ...suggestion, userRelevance: suggestion.relevance };

      const daysSinceLastUse = (now - behaviorData.lastUsed) / (1000 * 60 * 60 * 24);
      const recencyFactor = Math.exp(-daysSinceLastUse / 30); // 30天的半衰期
      const behaviorScore = behaviorData.count * recencyFactor;

      return {
        ...suggestion,
        userRelevance: suggestion.relevance * (1 + behaviorScore * 0.1) // 增加最多10%的权重
      };
    });
  }

  let allSuggestions = [];
  let displayedSuggestions = 0;
  const suggestionsPerLoad = 10; // 每次加载10个建议

  let isScrollListenerAttached = false;

  function showSuggestions(suggestions) {
    if (!Array.isArray(suggestions) || suggestions.length === 0) {
      hideSuggestions();
      return;
    }

    allSuggestions = suggestions;
    displayedSuggestions = 0;
    searchSuggestions.innerHTML = '';
  
    const searchForm = document.querySelector('.search-form');
    searchForm.classList.add('focused-with-suggestions');

    const suggestionsWrapper = document.querySelector('.search-suggestions-wrapper');
    if (suggestionsWrapper) {
      suggestionsWrapper.style.display = 'block';
    }
    searchSuggestions.style.display = 'block';

    // 显示 line-container
    const lineContainer = document.getElementById('line-container');
    lineContainer.style.display = 'block'; // 显示线条

    // Set a fixed height for the suggestions container
    searchSuggestions.style.maxHeight = '390px'; // Adjust this value as needed
    searchSuggestions.style.overflowY = 'auto';

    loadMoreSuggestions();

    if (!isScrollListenerAttached) {
      searchSuggestions.addEventListener('scroll', throttledHandleScroll);
      isScrollListenerAttached = true;
    }
    setTimeout(() => {
    }, 0);
  }

  function loadMoreSuggestions() {
    if (!Array.isArray(allSuggestions) || allSuggestions.length === 0) {
      return;
    }

    const remainingSuggestions = allSuggestions.length - displayedSuggestions;
    const suggestionsToAdd = Math.min(remainingSuggestions, 10);

    if (suggestionsToAdd <= 0) {
      return;
    }

    const fragment = document.createDocumentFragment();
    for (let i = displayedSuggestions; i < displayedSuggestions + suggestionsToAdd; i++) {
      const li = createSuggestionElement(allSuggestions[i]);
      fragment.appendChild(li);
    }

    searchSuggestions.appendChild(fragment);
    displayedSuggestions += suggestionsToAdd;

  }

  function throttle(func, limit) {
    let inThrottle;
    return function() {
      const args = arguments;
      const context = this;
      if (!inThrottle) {
        func.apply(context, args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    }
  }

  const throttledHandleScroll = throttle(function() {
    const scrollPosition = searchSuggestions.scrollTop + searchSuggestions.clientHeight;
    const scrollHeight = searchSuggestions.scrollHeight;
    if (scrollPosition >= scrollHeight - 20 && displayedSuggestions < allSuggestions.length) {
      loadMoreSuggestions();
    }
  }, 200);  // 限制为每200毫秒最多执行一次

  function showNoMoreSuggestions() {
    const existingNoMore = searchSuggestions.querySelector('.no-more-suggestions');
    if (!existingNoMore) {
      const noMoreElement = document.createElement('li');
      noMoreElement.className = 'no-more-suggestions';
      noMoreElement.style.height = '38px'; // 设置一个固定高度，与他建议项保持一致
      noMoreElement.style.visibility = 'hidden'; // 使元素不可见，但保留空间
      searchSuggestions.appendChild(noMoreElement);
    }
  }

  // 修改创建建议元素的函数
  function createSuggestionElement(suggestion) {
    const li = document.createElement('li');
    const displayUrl = suggestion.url ? formatUrl(suggestion.url) : '';
    li.setAttribute('data-type', suggestion.type);
    if (suggestion.url) {
      li.setAttribute('data-url', suggestion.url);
    }
    const searchSvgIcon = `<svg class="suggestion-icon" viewBox="0 0 1024 1024" version="1.1" xmlns="http://www.w3.org/2000/svg" width="20" height="20">
  <path d="M466.624 890.432a423.296 423.296 0 0 1-423.936-423.04C42.688 233.728 231.936 42.624 466.56 42.624a423.68 423.68 0 0 1 423.936 424.64 437.952 437.952 0 0 1-56.32 213.12 47.872 47.872 0 0 1-64.128 17.28 48 48 0 0 1-17.216-64.256c29.76-50.176 43.84-106.56 43.84-166.144-1.6-183.36-148.608-330.624-330.112-330.624a330.432 330.432 0 0 0-330.112 330.624 329.408 329.408 0 0 0 330.112 330.688c57.92 0 115.776-15.68 165.824-43.904a47.872 47.872 0 0 1 64.128 17.28 48 48 0 0 1-17.152 64.192 443.584 443.584 0 0 1-212.8 54.848z" fill="#334155"></path>
  <path d="M466.624 890.432a423.296 423.296 0 0 1-423.936-423.04c0-75.264 20.288-148.928 56.32-213.12a47.872 47.872 0 0 1 64.128-17.28 48 48 0 0 1 17.216 64.256 342.08 342.08 0 0 0-43.84 166.08c0 181.76 147.072 330.688 330.112 330.688a329.408 329.408 0 0 0 330.112-330.688A330.432 330.432 0 0 0 466.56 136.704c-57.856 0-115.776 15.68-165.824 43.84a47.872 47.872 0 0 1-64.128-17.216 48 48 0 0 1 17.216-64.256A436.032 436.032 0 0 1 466.56 42.688c233.088 0 422.4 189.568 422.4 424.64a422.016 422.016 0 0 1-422.4 423.104z" fill="#334155"></path>
  <path d="M934.4 981.312a44.992 44.992 0 0 1-32.832-14.08l-198.72-199.04c-18.752-18.816-18.752-48.576 0-65.792 18.752-18.816 48.512-18.816 65.728 0l198.656 199.04c18.816 18.752 18.816 48.576 0 65.792a47.68 47.68 0 0 1-32.832 14.08z" fill="#334155"></path>
</svg>`;
    // 限制建议文本的长度
    const maxTextLength = 20; // 你可以根据需要调整这个值
    const truncatedText = suggestion.text.length > maxTextLength 
      ? suggestion.text.substring(0, maxTextLength) + '...' 
      : suggestion.text;

    li.innerHTML = `
    ${suggestion.type === 'search' ? searchSvgIcon : '<span class="material-icons suggestion-icon"></span>'}
    <div class="suggestion-content">
      <span class="suggestion-text" title="${suggestion.text}">${truncatedText}</span>
      ${displayUrl ? `<span class="suggestion-dash">-</span><span class="suggestion-url">${displayUrl}</span>` : ''}
    </div>
    <span class="suggestion-type">${suggestion.type}</span>
  `;

    if (suggestion.url && suggestion.type !== 'search') {
      getFavicon(suggestion.url, (faviconUrl) => {
        const iconSpan = li.querySelector('.suggestion-icon');
        iconSpan.innerHTML = `<img src="${faviconUrl}" alt="" class="favicon">`;
      });
    }

    li.addEventListener('click', async () => {
      if (suggestion.url) {
        // 根据设置决定打开方式
        chrome.storage.sync.get('openSearchInNewTab', (result) => {
          const openInNewTab = result.openSearchInNewTab !== false; // 默认为 true
          
          if (openInNewTab) {
            window.open(suggestion.url, '_blank');
          } else {
            window.location.href = suggestion.url;
          }
        });
        
        await saveUserBehavior(suggestion.url);
      } else {
        searchInput.value = suggestion.text;
        searchInput.focus();
        queueSearch();
        await saveUserBehavior(suggestion.text);
      }
      hideSuggestions();
    });

    return li;
  }

  function formatUrl(url) {
    try {
      const urlObj = new URL(url);
      let domain = urlObj.hostname;

      // 移除 'www.' 前缀（如果存在）
      domain = domain.replace(/^www\./, '');

      // 如果路径不只是 '/'
      let path = urlObj.pathname;
      if (path && path !== '/') {
        // 截断长路径
        path = path.length > 10 ? path.substring(0, 10) + '...' : path;
        domain += path;
      }

      return domain;
    } catch (e) {
      // 如果 URL 解析失败，返回空字符串
      return '';
    }
  }


  // Add this function to fetch favicons
  function getFavicon(url, callback) {
    const faviconURL = `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`;
    const img = new Image();
    img.onload = function () {
      callback(faviconURL);
    };
    img.onerror = function () {
      callback(''); // Return an empty string if favicon is not found
    };
    img.src = faviconURL;
  }

  // Add this function to fetch favicon online as a fallback
  function fetchFaviconOnline(url, callback) {
    const domain = new URL(url).hostname;
    const faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
    const img = new Image();
    img.onload = function () {
      cacheFavicon(domain, faviconUrl);
      callback(faviconUrl);
    };
    img.onerror = function () {
      callback('');
    };
    img.src = faviconUrl;
  }

  // Add this function to cache favicons
  function cacheFavicon(domain, faviconUrl) {
    const data = {};
    data[domain] = faviconUrl;
    chrome.storage.local.set(data);
  }

  async function showDefaultSuggestions() {
    // 首先检查设置
    const settings = await new Promise(resolve => {
      chrome.storage.sync.get(
        ['showHistorySuggestions', 'showBookmarkSuggestions'],
        resolve
      );
    });

    let suggestions = [];

    // 只有在启用了历史记录建议时才获取历史记录
    if (settings.showHistorySuggestions !== false) {
      const recentHistory = await getRecentHistory(20);
      suggestions = suggestions.concat(recentHistory.map(item => ({
        text: item.text,
        url: item.url,
        type: 'history',
        relevance: item.relevance
      })));
    } else {
      // 如果历史记录已关闭且没有搜索词，不显示任何建议
      if (!searchInput.value.trim()) {
        hideSuggestions();
        return;
      }
    }

    // 如果启用了书签建议，可以在这里添加最近的书签
    if (settings.showBookmarkSuggestions !== false) {
      const recentBookmarks = await new Promise(resolve => {
        chrome.bookmarks.getRecent(10, resolve);
      });
      
      suggestions = suggestions.concat(recentBookmarks.map(item => ({
        text: item.title,
        url: item.url,
        type: 'bookmark',
        relevance: 1
      })));
    }

    // 如果没有任何建议，则不显示建议列表
    if (suggestions.length === 0) {
      hideSuggestions();
      return;
    }

    showSuggestions(suggestions);
  }

  // 修改 handleInput 函数
  const handleInput = debounce(async () => {
    const query = searchInput.value.trim();
    showLoadingIndicator();
    
    if (query) {
      const suggestions = await getSuggestions(query);
      hideLoadingIndicator();
      // 移除 length > 1 的判断，因为我们总是想显示搜索建议
      showSuggestions(suggestions);
    } else {
      hideLoadingIndicator();
      showDefaultSuggestions();
    }
    updateSubmitButtonState();
  }, 300);

  // 同样修改 focus 事件监听器
  searchInput.addEventListener('focus', async () => {
    const searchForm = document.querySelector('.search-form');
    searchForm.classList.add('focused');
    
    if (searchInput.value.trim() === '') {
      await showDefaultSuggestions();
    } else {
      const suggestions = await getSuggestions(searchInput.value.trim());
      // 移除 length > 1 的判断
      showSuggestions(suggestions);
    }
  });

  // 处理输入事件
  searchInput.addEventListener('input', () => {
    handleInput();
    updateSubmitButtonState();
    if (searchInput.value.trim() === '') {
      showDefaultSuggestions();
    }
  });

  // 处理键盘导航
  searchInput.addEventListener('keydown', (e) => {
    const items = searchSuggestions.querySelectorAll('li');
    let index = Array.from(items).findIndex(item => item.classList.contains('keyboard-selected'));

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (index < items.length - 1) index++;
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (index > 0) index--;
        break;
      case 'Enter':
        e.preventDefault();
        if (e.metaKey || e.ctrlKey) {
          // 处理 Cmd/Ctrl + Enter
          const query = searchInput.value.trim();
          if (query) {
            openAllSearchEngines(query);
          }
        } else if (index !== -1) {
          e.stopPropagation(); // 阻止事件冒泡
          const selectedItem = items[index];
          const suggestionType = selectedItem.getAttribute('data-type');
          if (suggestionType === 'history' || suggestionType === 'bookmark') {
            const url = selectedItem.getAttribute('data-url');
            if (url) {
              window.open(url, '_blank');
              hideSuggestions();
              return;
            }
          }
          selectedItem.click();
        } else {
          performSearch(searchInput.value.trim());
        }
        return;
      default:
        return;
    }

    items.forEach(item => item.classList.remove('keyboard-selected'));
    if (index !== -1) {
      items[index].classList.add('keyboard-selected');
      // 只在选择搜索建议时更新输入框的值
      const selectedItem = items[index];
      const suggestionType = selectedItem.getAttribute('data-type');
      if (suggestionType === 'search') {
        searchInput.value = selectedItem.querySelector('.suggestion-text').textContent;
      }
    }
  })

  // 添加防抖函数
  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }



  function hideSuggestions() {
    if (isChangingSearchEngine) {
      return; // 如果正在切换搜索引擎，不隐藏建议列表
    }
    const searchForm = document.querySelector('.search-form');
    searchForm.classList.remove('focused-with-suggestions');

    const suggestionsWrapper = document.querySelector('.search-suggestions-wrapper');
    if (suggestionsWrapper) {
      suggestionsWrapper.style.display = 'none';
    }
    if (searchSuggestions) {
      searchSuggestions.style.display = 'none';
      searchSuggestions.innerHTML = ''; // Clear the suggestions
    }

    // 隐藏 line-container
    const lineContainer = document.getElementById('line-container');
    lineContainer.style.display = 'none'; // 隐藏线条

    if (isScrollListenerAttached) {
      searchSuggestions.removeEventListener('scroll', throttledHandleScroll);
      isScrollListenerAttached = false;
    }

    // Reset suggestions-related variables
    allSuggestions = [];
    displayedSuggestions = 0;
  }

  function showLoadingIndicator() {
    const loadingIndicator = document.createElement('div');
    loadingIndicator.className = 'loading-indicator';
    loadingIndicator.innerHTML = `
    <svg class="loading-spinner" viewBox="0 0 50 50">
      <circle class="spinner-path" cx="25" cy="25" r="20" fill="none" stroke-width="4"></circle>
    </svg>
  `;
    searchSuggestions.appendChild(loadingIndicator);
  }

  function hideLoadingIndicator() {
    const loadingIndicator = searchSuggestions.querySelector('.loading-indicator');
    if (loadingIndicator) {
      loadingIndicator.remove();
    }
  }


  // 修改这个函数
  function openAllSearchEngines(query) {
    const enabledEngines = SearchEngineManager.getEnabledEngines();

    const urls = enabledEngines
      .map(engine => getSearchUrl(engine.name, query));

    if (urls.length > 0) {
      window.lastSearchTrigger = 'cmdCtrlEnter';

      chrome.runtime.sendMessage({
        action: 'openMultipleTabsAndGroup',
        urls: urls,
        groupName: query
      }, function (response) {
        if (!response || !response.success) {
          console.error('打开多个标签页或创建标签组失败:', response ? response.error : '未知错误');
        }
      });
    } else {
      console.log('没有启用的搜索引擎');
    }
  }
});



// 确保在 DOMContentLoaded 时调用创建函数
document.addEventListener('DOMContentLoaded', function() {
  createSearchEngineDropdown();
  // ... 其他初始化代码 ...
});






  // 在适当时机调用此函数
  document.addEventListener('DOMContentLoaded', setVersionNumber);

  // 修改文档点击事件监听器，同时处理书签和文件夹的上下文菜单
  document.addEventListener('click', function (event) {
    // 关闭书签上下文菜单
    if (contextMenu) {
      contextMenu.style.display = 'none';
      currentBookmark = null;
    }
    
    // 关闭文件夹上下文菜单
    if (bookmarkFolderContextMenu) {
      bookmarkFolderContextMenu.style.display = 'none';
      currentBookmarkFolder = null;
    }
  });

  // 为上下文菜单添加阻止冒泡，防止点击菜单本身时关闭
  if (contextMenu) {
    contextMenu.addEventListener('click', function(event) {
      event.stopPropagation();
    });
  }

  if (bookmarkFolderContextMenu) {
    bookmarkFolderContextMenu.addEventListener('click', function(event) {
      event.stopPropagation();
    });
  }

  // 添加一个全局函数用于更新快捷链接显示状态
  function updateQuickLinksVisibility() {
    chrome.storage.sync.get(['enableQuickLinks'], function(result) {
      const quickLinksWrapper = document.querySelector('.quick-links-wrapper');
      if (quickLinksWrapper) {
        quickLinksWrapper.style.display = result.enableQuickLinks !== false ? 'flex' : 'none';
      }
    });
  }

  // 监听存储变化
  chrome.storage.onChanged.addListener(function(changes, namespace) {
    if (namespace === 'sync' && changes.enableQuickLinks) {
      updateQuickLinksVisibility();
    }
    if (namespace === 'sync' && (changes.folderTintEnabled || changes.folderDisplayColors)) {
      refreshFolderTints();
    }
  });

  // 添加搜索引擎变更事件监听
  document.addEventListener('defaultSearchEngineChanged', (event) => {
    console.log('[Search] Default engine changed:', event.detail.engine);
    // 可以在这里添加其他需要响应搜索引擎变更的逻辑
    createTemporarySearchTabs(); // 添加这行以更新临时搜索标签
  });


  // 新增辅助函数


  async function toggleDefaultFolder(folder) {
    if (!folder?.dataset?.id) {
      console.error('Invalid folder object:', folder);
      return;
    }

    const folderId = folder.dataset.id;
    // 根据不同的文件夹元素结构获取文件夹名称
    let folderName;
    if (folder.classList.contains('bookmark-folder')) {
        // 主内容区的文件夹卡片
        folderName = folder.querySelector('.card-title')?.textContent;
    } else {
        // 侧边栏的文件夹
        folderName = folder.dataset.title || folder.textContent.trim();
    }
    
    console.log('Toggle default folder:', {
        folderId,
        folderName,
        element: folder
    });

    if (!folderName) {
        console.error('Could not find folder name');
        return;
    }

    try {
        const data = await chrome.storage.sync.get('defaultFolders');
        let defaultFolders = data.defaultFolders?.items || [];
        const isDefault = defaultFolders.some(f => f.id === folderId);

        if (isDefault) {
            defaultFolders = defaultFolders.filter(f => f.id !== folderId);
            defaultFolders = defaultFolders.map((f, index) => ({
                ...f,
                order: index
            }));
            showToast(chrome.i18n.getMessage("removedFromDefaultFolders", [folderName]));
        } else {
            if (defaultFolders.length >= 8) {
                showToast(chrome.i18n.getMessage("maxDefaultFoldersReached"));
                return;
            }
            defaultFolders.push({
                id: folderId,
                name: folderName,
                order: defaultFolders.length
            });
            showToast(chrome.i18n.getMessage("addedToDefaultFolders", [folderName]));
        }

        await chrome.storage.sync.set({
            defaultFolders: {
                items: defaultFolders,
                lastUpdated: Date.now()
            }
        });

        // 立即更新UI
        await initDefaultFoldersTabs();

        // 如果是新添加的默认文件夹，自动切换到该文件夹
        if (!isDefault) {
            await switchToFolder(folderId);
        }

        // 触发更新事件
        document.dispatchEvent(new CustomEvent('defaultFoldersChanged', {
            detail: { folders: defaultFolders }
        }));

    } catch (error) {
        console.error('Error toggling default folder:', error);
        showToast('操作失败，请重试');
    }
  }





  // 监听默认文件夹变化
  document.addEventListener('defaultFoldersChanged', async (event) => {
    await initDefaultFoldersTabs();
  });

  // 在文档加载完成后初始化
  document.addEventListener('DOMContentLoaded', async () => {
    await initDefaultFoldersTabs();
  });



// 获取版本号并设置
function setVersionNumber() {
  const manifest = chrome.runtime.getManifest();
  const versionElement = document.querySelector('.about-version');
  
  if (versionElement && manifest) {
    // 移除 data-i18n 属性，因为我们要直接设置完整的本地化文本
    versionElement.removeAttribute('data-i18n');
    
    // 获取本地化的版本号文本并设置
    const versionText = chrome.i18n.getMessage('version', [manifest.version]);
    versionElement.textContent = versionText;
  }
}

// 确保在 DOM 加载完成后调用
document.addEventListener('DOMContentLoaded', () => {
  // 延迟一小段时间执行，确保其他初始化完成
  setTimeout(setVersionNumber, 100);
});

function updateDefaultFoldersTabsVisibility() {
  const defaultFoldersTabs = document.querySelector('.default-folders-tabs');
  const sidebarContainer = document.getElementById('sidebar-container');
  const tabsContainer = document.querySelector('.tabs-container');

  if (!defaultFoldersTabs || !tabsContainer) return;

  // 检查标签数量
  const folderTabs = tabsContainer.querySelectorAll('.folder-tab');
  defaultFoldersTabs.classList.toggle('show', folderTabs.length > 1);

  // 处理侧边栏状态
  if (sidebarContainer) {
    defaultFoldersTabs.classList.toggle('sidebar-expanded', !sidebarContainer.classList.contains('collapsed'));
    defaultFoldersTabs.classList.toggle('sidebar-collapsed', sidebarContainer.classList.contains('collapsed'));
  }
}

// 监听侧边栏状态变化
document.addEventListener('DOMContentLoaded', () => {
  const sidebarContainer = document.getElementById('sidebar-container');
  if (sidebarContainer) {
    const observer = new MutationObserver(updateDefaultFoldersTabsVisibility);
    observer.observe(sidebarContainer, { attributes: true, attributeFilter: ['class'] });
  }

  // 初始化状态
  updateDefaultFoldersTabsVisibility();
});

// 在标签更新时调用
document.addEventListener('defaultFoldersChanged', updateDefaultFoldersTabsVisibility);

// [设置面板丝滑化] 打开设置时锁背景滚动，但直接改 body.style.overflow 会让
// 滚动条消失、可视宽度突然 +15px，整页（尤其是书签栅格）要重新布局，
// 表现就是"点设置卡一下、内容还横向跳一格"。这里把滚动条宽度补成 padding，
// 内容宽度保持不变，只剩一次便宜的绘制。
function tmLockBodyScroll() {
  const body = document.body;
  if (body.dataset.tmScrollLocked === '1') return;
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  body.dataset.tmScrollLocked = '1';
  body.style.overflow = 'hidden';
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${scrollbarWidth}px`;
  }
}

function tmUnlockBodyScroll() {
  const body = document.body;
  if (body.dataset.tmScrollLocked !== '1') return;
  body.dataset.tmScrollLocked = '0';
  body.style.overflow = '';
  body.style.paddingRight = '';
}

// 让 settings.js 的关闭路径（点空白处关闭）也能恢复滚动
window.tmUnlockBodyScroll = tmUnlockBodyScroll;

// 在适当位置添加或修改
function openSettingsModal() {
  // 修改为打开侧边栏
  const settingsSidebar = document.getElementById('settings-sidebar');
  const settingsOverlay = document.getElementById('settings-overlay');
  
  if (settingsSidebar && settingsOverlay) {
    settingsSidebar.classList.add('open');
    settingsOverlay.classList.add('open');
    tmLockBodyScroll(); // 防止背景滚动（补齐滚动条宽度，避免整页重排）
  } else {
    console.error('Settings sidebar not found');
  }
}

// 确保在 DOMContentLoaded 事件中初始化设置图标点击事件
document.addEventListener('DOMContentLoaded', function() {
  // ... 其他初始化代码 ...
  
  // 设置图标点击事件
  const settingsIcon = document.querySelector('.settings-icon a');
  if (settingsIcon) {
    settingsIcon.addEventListener('click', function(e) {
      e.preventDefault();
      openSettingsModal();
    });
  }
  
  // 关闭按钮点击事件
  const closeButton = document.querySelector('.settings-sidebar-close');
  if (closeButton) {
    closeButton.addEventListener('click', function() {
      const settingsSidebar = document.getElementById('settings-sidebar');
      const settingsOverlay = document.getElementById('settings-overlay');
      
      settingsSidebar.classList.remove('open');
      settingsOverlay.classList.remove('open');
      tmUnlockBodyScroll(); // 恢复背景滚动
    });
  }
  
  // 遮罩层点击事件
  const settingsOverlay = document.getElementById('settings-overlay');
  if (settingsOverlay) {
    settingsOverlay.addEventListener('click', function() {
      const settingsSidebar = document.getElementById('settings-sidebar');
      
      settingsSidebar.classList.remove('open');
      settingsOverlay.classList.remove('open');
      tmUnlockBodyScroll(); // 恢复背景滚动
    });
  }
});

// 添加滚动指示器功能
function initScrollIndicator() {
  const bookmarksContainer = document.querySelector('.bookmarks-container');
  const bookmarksList = document.getElementById('bookmarks-list');
  
  if (!bookmarksContainer || !bookmarksList) return;
  
  // 创建滚动指示器
  const scrollIndicator = document.createElement('div');
  scrollIndicator.className = 'scroll-indicator';
  scrollIndicator.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="7 13 12 18 17 13"></polyline>
      <polyline points="7 6 12 11 17 6"></polyline>
    </svg>
  `;
  bookmarksContainer.appendChild(scrollIndicator);
  
  // 滚动状态变量
  let scrollTimeout;
  let isScrolling = false;
  
  // 检查是否需要滚动
  function checkScrollable() {
    const isScrollable = bookmarksList.scrollHeight > bookmarksList.clientHeight;
    
    if (isScrollable) {
      scrollIndicator.style.display = 'flex';
      // 添加动画类
      if (!scrollIndicator.classList.contains('animate')) {
        scrollIndicator.classList.add('animate');
        // 5秒后移除动画
        setTimeout(() => {
          scrollIndicator.classList.remove('animate');
        }, 5000);
      }
    } else {
      scrollIndicator.style.display = 'none';
    }
  }
  
  // 监听滚动事件
  bookmarksList.addEventListener('scroll', () => {
    // 如果已经滚动到底部，隐藏指示器
    const isAtBottom = bookmarksList.scrollHeight - bookmarksList.scrollTop <= bookmarksList.clientHeight + 10;
    if (isAtBottom) {
      scrollIndicator.style.opacity = '0';
    } else {
      scrollIndicator.style.opacity = '';
    }
    
    // 添加滚动中的类
    if (!isScrolling) {
      isScrolling = true;
      bookmarksList.classList.add('scrolling');
    }
    
    // 清除之前的定时器
    clearTimeout(scrollTimeout);
    
    // 设置新的定时器，滚动停止1.5秒后移除滚动中的类
    scrollTimeout = setTimeout(() => {
      isScrolling = false;
      bookmarksList.classList.remove('scrolling');
    }, 1500);
  });
  
  // 鼠标进入书签列表时，如果可滚动，添加滚动中的类
  bookmarksList.addEventListener('mouseenter', () => {
    if (bookmarksList.scrollHeight > bookmarksList.clientHeight) {
      bookmarksList.classList.add('scrolling');
      
      // 鼠标离开时，如果不在滚动，移除滚动中的类
      const handleMouseLeave = () => {
        if (!isScrolling) {
          bookmarksList.classList.remove('scrolling');
        }
        bookmarksList.removeEventListener('mouseleave', handleMouseLeave);
      };
      
      bookmarksList.addEventListener('mouseleave', handleMouseLeave);
    }
  });
  
  // 初始检查和窗口大小变化时重新检查
  checkScrollable();
  window.addEventListener('resize', _.debounce(checkScrollable, 200));
  
  // 当书签列表内容变化时重新检查
  const observer = new MutationObserver(_.debounce(checkScrollable, 200));
  observer.observe(bookmarksList, { childList: true, subtree: true });
  
  // 点击指示器滚动到下一屏
  scrollIndicator.addEventListener('click', () => {
    const currentScroll = bookmarksList.scrollTop;
    const nextScroll = currentScroll + bookmarksList.clientHeight * 0.8;
    bookmarksList.scrollTo({
      top: nextScroll,
      behavior: 'smooth'
    });
    
    // 点击时添加滚动中的类
    bookmarksList.classList.add('scrolling');
    isScrolling = true;
    
    // 清除之前的定时器
    clearTimeout(scrollTimeout);
    
    // 设置新的定时器
    scrollTimeout = setTimeout(() => {
      isScrolling = false;
      bookmarksList.classList.remove('scrolling');
    }, 1500);
  });

  // 监听触摸事件，支持触摸设备
  bookmarksList.addEventListener('touchstart', () => {
    bookmarksList.classList.add('scrolling');
    isScrolling = true;
    
    // 清除之前的定时器
    clearTimeout(scrollTimeout);
  });
  
  bookmarksList.addEventListener('touchend', () => {
    // 设置新的定时器，触摸结束后1.5秒移除滚动中的类
    clearTimeout(scrollTimeout);
    scrollTimeout = setTimeout(() => {
      isScrolling = false;
      bookmarksList.classList.remove('scrolling');
    }, 1500);
  });
  
  // 初始检查和窗口大小变化时重新检查
}

// 在DOMContentLoaded事件中调用
document.addEventListener('DOMContentLoaded', function() {
  // 初始化虚拟滚动
  initVirtualScroll();
  
  // 初始化滚动指示器
  initScrollIndicator();
  
  // 其他初始化代码...
  startPeriodicSync();
});


/* ============================================================================
 * [书签移动增强]
 * 1. 拖拽：把书签卡片（尤其是"未分类"的书签）拖到侧边栏文件夹、或拖动区域里的
 *    文件夹卡片上，即可移动到该文件夹；在同一个列表内拖动仍然是排序。
 * 2. 右键菜单：书签 / 文件夹都支持"移动到指定文件夹"，弹出可搜索的文件夹树。
 * ========================================================================== */

const TM_DRAG_THRESHOLD = 6; // 起拖阈值（像素）

let tmDragState = null;      // 当前拖拽状态
let tmDragDropTarget = null; // 当前高亮的文件夹
let tmDragBound = false;     // 事件是否已绑定
let tmMoveTarget = null;     // 右键"移动到指定文件夹"的目标
let tmMoveTargetParentId = null;
let tmPickerSelected = null;

/* ---------- chrome.bookmarks Promise 封装 ---------- */

function tmBmGet(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.get(id, (nodes) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      resolve(nodes || []);
    });
  });
}

function tmBmGetChildren(id) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.getChildren(id, (children) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      resolve(children || []);
    });
  });
}

function tmBmMove(id, info) {
  return new Promise((resolve, reject) => {
    chrome.bookmarks.move(id, info, (result) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      resolve(result);
    });
  });
}

/* ---------- 把书签/文件夹移动到指定文件夹 ---------- */

async function moveBookmarkToFolder(itemId, folderId, folderTitle) {
  if (!itemId || !folderId || folderId === '0') {
    throw new Error(getLocalizedMessage('moveToFolderFailed'));
  }

  const nodes = await tmBmGet(itemId);
  const item = nodes && nodes[0];
  if (!item) {
    throw new Error(getLocalizedMessage('moveToFolderFailed'));
  }

  if (item.parentId === folderId) {
    Utilities.showToast(getLocalizedMessage('bookmarkAlreadyInFolder'));
    return false;
  }

  // 文件夹不能移动到自身或自己的子文件夹中
  if (!item.url) {
    let cursor = folderId;
    const visited = new Set();
    while (cursor && cursor !== '0' && !visited.has(cursor)) {
      if (cursor === itemId) {
        throw new Error(getLocalizedMessage('cannotMoveFolderIntoItself'));
      }
      visited.add(cursor);
      const parentNodes = await tmBmGet(cursor).catch(() => []);
      cursor = parentNodes && parentNodes[0] ? parentNodes[0].parentId : null;
    }
  }

  const children = await tmBmGetChildren(folderId).catch(() => []);
  const targetIndex = children ? children.length : 0;

  await tmBmMove(itemId, { parentId: folderId, index: targetIndex });

  // [书签同步增强] 移动是我们自己做的，界面马上会局部刷新，
  // 这里压一下 onMoved 触发的整页重渲染，避免刚拖完就闪一下。
  if (typeof tmSuppressSyncUntil === 'number') {
    tmSuppressSyncUntil = Date.now() + 600;
  }

  // 清掉缓存，避免界面显示旧数据
  bookmarksCache.delete(folderId);
  bookmarksCache.delete(item.parentId);

  // 刷新当前正在浏览的文件夹
  const list = document.getElementById('bookmarks-list');
  const currentParentId = list && list.dataset.parentId ? list.dataset.parentId : '1';
  if (tmSearchActive && tmSearchQuery) {
    // [侧栏书签搜索] 搜索态下重算结果，不切回文件夹视图
    tmSearchIndex = null;
    await tmRunBookmarkSearch(tmSearchQuery);
  } else if (currentParentId !== folderId && typeof updateBookmarksDisplay === 'function') {
    await updateBookmarksDisplay(currentParentId);
  }

  let targetTitle = folderTitle;
  if (!targetTitle) {
    const folderNodes = await tmBmGet(folderId).catch(() => []);
    targetTitle = folderNodes && folderNodes[0] ? folderNodes[0].title : '';
  }

  const message = chrome.i18n.getMessage('moveToFolderSuccess', [item.title || '', targetTitle || '']);
  Utilities.showToast(message || `${item.title || ''} → ${targetTitle || ''}`);

  return true;
}

/* ---------- 拖拽：初始化 ---------- */

function initializeBookmarkDragDrop() {
  const list = document.getElementById('bookmarks-list');
  if (!list) return;

  if (tmDragBound) return;
  tmDragBound = true;

  // 阻止 <a> 的原生链接拖拽，否则会打断自定义拖拽
  list.addEventListener('dragstart', (event) => {
    event.preventDefault();
  });

  list.addEventListener('pointerdown', onBookmarkPointerDown);

  document.addEventListener('pointermove', onBookmarkPointerMove, { passive: false });
  document.addEventListener('pointerup', onBookmarkPointerUp);
  document.addEventListener('pointercancel', () => endBookmarkDrag());

  window.addEventListener('blur', () => {
    if (tmDragState && tmDragState.active) {
      endBookmarkDrag();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && tmDragState && tmDragState.active) {
      endBookmarkDrag();
    }
  });
}

function onBookmarkPointerDown(event) {
  // 仅支持鼠标左键拖拽（触屏保持原来的滚动/点击行为）
  if (event.button !== 0) return;
  if (event.pointerType && event.pointerType !== 'mouse') return;
  // [侧栏书签搜索] 搜索结果是一个混合视图，不参与拖拽/排序
  if (tmSearchActive) return;

  const card = event.target.closest('#bookmarks-list .card');
  if (!card) return;
  if (event.target.closest('input, textarea, select, button')) return;

  tmDragState = {
    card,
    itemId: card.dataset.id,
    parentId: card.dataset.parentId,
    title: card.dataset.title || card.querySelector('.card-title')?.textContent || '',
    isFolder: card.classList.contains('bookmark-folder'),
    startX: event.clientX,
    startY: event.clientY,
    active: false,
    ghost: null,
    tip: null
  };
}

function onBookmarkPointerMove(event) {
  const state = tmDragState;
  if (!state) return;

  if (!state.active) {
    const distance = Math.hypot(event.clientX - state.startX, event.clientY - state.startY);
    if (distance < TM_DRAG_THRESHOLD) return;
    if (!startBookmarkDrag(state)) {
      tmDragState = null;
      return;
    }
  }

  event.preventDefault();
  moveBookmarkGhost(state, event.clientX, event.clientY);
  updateBookmarkDropTarget(event.clientX, event.clientY);
}

function startBookmarkDrag(state) {
  const rect = state.card.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;

  const ghost = state.card.cloneNode(true);
  ghost.classList.add('tm-drag-ghost');
  ghost.removeAttribute('href');
  ghost.removeAttribute('id');
  ghost.setAttribute('draggable', 'false');
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  document.body.appendChild(ghost);

  const tip = document.createElement('div');
  tip.className = 'tm-drag-tip';
  tip.style.display = 'none';
  document.body.appendChild(tip);

  state.ghost = ghost;
  state.tip = tip;
  state.offsetX = Math.min(rect.width * 0.5, 90);
  state.offsetY = Math.min(rect.height * 0.5, 26);
  state.active = true;

  state.card.classList.add('tm-drag-source');
  document.body.classList.add('tm-dragging');
  return true;
}

function moveBookmarkGhost(state, x, y) {
  if (!state.ghost) return;
  state.ghost.style.left = `${x - state.offsetX}px`;
  state.ghost.style.top = `${y - state.offsetY}px`;
  if (state.tip && state.tip.style.display !== 'none') {
    state.tip.style.left = `${x + 14}px`;
    state.tip.style.top = `${y + 16}px`;
  }
}

function updateBookmarkDropTarget(x, y) {
  const state = tmDragState;
  if (!state) return;

  let targetEl = null;
  const under = document.elementFromPoint(x, y);
  if (under) {
    targetEl = under.closest('.bookmark-folder, #categories-list li.folder-item');
  }

  // 不能拖到自己身上
  if (targetEl && targetEl.dataset.id === state.itemId) {
    targetEl = null;
  }

  if (tmDragDropTarget && tmDragDropTarget !== targetEl) {
    tmDragDropTarget.classList.remove('tm-drop-hover');
  }
  tmDragDropTarget = targetEl;

  if (targetEl) {
    targetEl.classList.add('tm-drop-hover');
    const title = targetEl.dataset.title || targetEl.textContent.trim();
    if (state.tip) {
      state.tip.textContent = `${getLocalizedMessage('moveToFolder')}：${title}`;
      state.tip.style.display = 'block';
    }
  } else if (state.tip) {
    state.tip.style.display = 'none';
  }
}

function onBookmarkPointerUp(event) {
  const state = tmDragState;
  if (!state) return;

  if (!state.active) {
    tmDragState = null;
    return;
  }

  const targetEl = tmDragDropTarget;
  const targetFolderId = targetEl ? targetEl.dataset.id : null;
  const targetFolderTitle = targetEl
    ? (targetEl.dataset.title || targetEl.textContent.trim())
    : '';

  const list = document.getElementById('bookmarks-list');
  const cards = list ? Array.from(list.children).filter(el => el.classList && el.classList.contains('card')) : [];
  const currentIndex = list ? cards.indexOf(state.card) : -1;

  let targetIndex = null;
  if (!targetFolderId && list) {
    const rect = list.getBoundingClientRect();
    const insideList = event.clientX >= rect.left && event.clientX <= rect.right &&
                       event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (insideList) {
      targetIndex = computeBookmarkDropIndex(cards, state.card, event.clientX, event.clientY);
    }
  }

  const itemId = state.itemId;
  const itemTitle = state.title;
  const card = state.card;
  const isFolder = state.isFolder;

  endBookmarkDrag();
  suppressClickUntil = Date.now() + 250;

  // 拖到文件夹上：移动进文件夹
  if (targetFolderId) {
    if (isFolder && targetFolderId === itemId) return;
    moveItemIntoFolderByDrag({ itemId, title: itemTitle }, targetFolderId, targetFolderTitle, card);
    return;
  }

  // 在列表内拖动：调整顺序
  if (targetIndex !== null && currentIndex >= 0 && targetIndex !== currentIndex) {
    const parentId = list.dataset.parentId || '1';
    showMovingFeedback(card);
    moveBookmark(itemId, parentId, targetIndex)
      .then(() => updateBookmarksDisplay(parentId))
      .then(() => highlightBookmark(itemId))
      .catch((error) => {
        console.error('Error reordering bookmark:', error);
        hideMovingFeedback(card);
        showErrorFeedback(card);
        syncBookmarkOrder(parentId);
      });
  }
}

function computeBookmarkDropIndex(cards, draggedCard, x, y) {
  const others = cards.filter(el => el !== draggedCard);
  if (!others.length) return 0;

  let nearest = null;
  let nearestDistance = Infinity;

  others.forEach((el) => {
    const rect = el.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const distance = (x - centerX) ** 2 + (y - centerY) ** 2;
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = { el, centerX };
    }
  });

  if (!nearest) return others.length;

  const index = others.indexOf(nearest.el);
  return x < nearest.centerX ? index : index + 1;
}

async function moveItemIntoFolderByDrag(item, folderId, folderTitle, card) {
  if (card) showMovingFeedback(card);

  try {
    await moveBookmarkToFolder(item.itemId, folderId, folderTitle);
  } catch (error) {
    console.error('Error moving bookmark into folder:', error);
    if (card) {
      hideMovingFeedback(card);
      showErrorFeedback(card);
    }
    Utilities.showToast(error && error.message ? error.message : getLocalizedMessage('moveToFolderFailed'));
  }
}

function endBookmarkDrag() {
  if (tmDragDropTarget) {
    tmDragDropTarget.classList.remove('tm-drop-hover');
    tmDragDropTarget = null;
  }

  if (tmDragState) {
    if (tmDragState.ghost) tmDragState.ghost.remove();
    if (tmDragState.tip) tmDragState.tip.remove();
    if (tmDragState.card) tmDragState.card.classList.remove('tm-drag-source');
  }

  document.body.classList.remove('tm-dragging');
  tmDragState = null;
}

/* ---------- 右键"移动到指定文件夹"弹窗 ---------- */

function openMoveToFolderDialog(bookmark) {
  if (!bookmark || !bookmark.id) return;

  const dialog = document.getElementById('move-folder-dialog');
  if (!dialog) return;

  tmMoveTarget = {
    id: bookmark.id,
    title: bookmark.title || '',
    url: bookmark.url || '',
    type: bookmark.type || 'bookmark'
  };
  tmMoveTargetParentId = null;
  tmPickerSelected = null;

  const searchInput = document.getElementById('move-folder-search');
  if (searchInput) searchInput.value = '';

  dialog.style.display = 'block';
  renderFolderPicker('');

  // 副标题：显示当前所在文件夹
  const subtitle = document.getElementById('move-folder-current');
  if (subtitle) subtitle.textContent = '';

  tmBmGet(tmMoveTarget.id).then((nodes) => {
    const node = nodes && nodes[0];
    if (!node || !subtitle) return;
    tmMoveTargetParentId = node.parentId;
    tmBmGet(node.parentId).then((parents) => {
      const parentTitle = parents && parents[0] ? parents[0].title : '';
      const text = chrome.i18n.getMessage('moveToFolderSubtitle', [tmMoveTarget.title, parentTitle]);
      subtitle.textContent = text || `${tmMoveTarget.title} · ${parentTitle}`;
      renderFolderPicker(searchInput ? searchInput.value : '');
    }).catch(() => {});
  }).catch(() => {});
}

async function renderFolderPicker(query = '') {
  const container = document.getElementById('move-folder-list');
  if (!container) return;

  const confirmButton = document.getElementById('move-folder-confirm');
  if (confirmButton) confirmButton.disabled = true;
  tmPickerSelected = null;

  const keyword = (query || '').trim().toLowerCase();

  let tree = [];
  try {
    tree = await chrome.bookmarks.getTree();
  } catch (error) {
    console.warn('Failed to load bookmark tree:', error);
  }

  const rows = [];
  const walk = (nodes, depth) => {
    (nodes || []).forEach((node) => {
      if (!node.children) return;          // 只列文件夹
      if (node.id === '0') {
        walk(node.children, depth);        // 跳过虚拟根节点
        return;
      }
      if (tmMoveTarget && !tmMoveTarget.url && node.id === tmMoveTarget.id) {
        return;                            // 文件夹不能移动到自己里面
      }
      rows.push({ node, depth });
      walk(node.children, depth + 1);
    });
  };
  walk(tree, 0);

  const filtered = keyword
    ? rows.filter(row => (row.node.title || '').toLowerCase().includes(keyword))
    : rows;

  container.innerHTML = '';

  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'tm-folder-empty';
    empty.textContent = getLocalizedMessage('noMatchingFolder');
    container.appendChild(empty);
    return;
  }

  filtered.forEach(({ node, depth }) => {
    const row = document.createElement('div');
    row.className = 'tm-folder-row';
    row.dataset.id = node.id;
    row.dataset.title = node.title || '';
    row.style.paddingLeft = `${8 + (keyword ? 0 : depth) * 18}px`;

    const icon = document.createElement('span');
    icon.className = 'tm-folder-icon';
    icon.innerHTML = ICONS.folder;

    const name = document.createElement('span');
    name.className = 'tm-folder-name';
    name.textContent = node.title || '';

    row.appendChild(icon);
    row.appendChild(name);

    if (tmMoveTargetParentId && node.id === tmMoveTargetParentId) {
      const badge = document.createElement('span');
      badge.className = 'tm-folder-badge';
      badge.textContent = getLocalizedMessage('currentFolderLabel');
      row.appendChild(badge);
    }

    row.addEventListener('click', () => selectFolderPickerRow(row));
    row.addEventListener('dblclick', () => {
      selectFolderPickerRow(row);
      confirmMoveToFolder(node.id, node.title || '');
    });

    container.appendChild(row);
  });

  container.scrollTop = 0;
}

function selectFolderPickerRow(row) {
  const container = document.getElementById('move-folder-list');
  if (!container) return;
  container.querySelectorAll('.tm-folder-row.selected').forEach(el => el.classList.remove('selected'));
  row.classList.add('selected');
  tmPickerSelected = {
    id: row.dataset.id,
    title: row.dataset.title || ''
  };
  const confirmButton = document.getElementById('move-folder-confirm');
  if (confirmButton) confirmButton.disabled = false;
}

async function confirmMoveToFolder(folderId, folderTitle) {
  if (!tmMoveTarget || !folderId) return;

  const dialog = document.getElementById('move-folder-dialog');
  const itemId = tmMoveTarget.id;
  tmMoveTarget = null;

  try {
    await moveBookmarkToFolder(itemId, folderId, folderTitle);
  } catch (error) {
    console.error('Error moving to folder:', error);
    Utilities.showToast(error && error.message ? error.message : getLocalizedMessage('moveToFolderFailed'));
  }

  if (dialog) dialog.style.display = 'none';
}

function closeMoveFolderDialog() {
  const dialog = document.getElementById('move-folder-dialog');
  if (dialog) dialog.style.display = 'none';
  tmMoveTarget = null;
  tmMoveTargetParentId = null;
  tmPickerSelected = null;
}

function initMoveFolderDialog() {
  const dialog = document.getElementById('move-folder-dialog');
  if (!dialog || dialog.dataset.tmBound === '1') return;
  dialog.dataset.tmBound = '1';

  dialog.querySelector('.tm-move-close')?.addEventListener('click', closeMoveFolderDialog);
  dialog.querySelector('#move-folder-cancel')?.addEventListener('click', closeMoveFolderDialog);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeMoveFolderDialog();
  });

  const searchInput = document.getElementById('move-folder-search');
  searchInput?.addEventListener('input', () => renderFolderPicker(searchInput.value));
  searchInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (tmPickerSelected) confirmMoveToFolder(tmPickerSelected.id, tmPickerSelected.title);
    }
  });

  const confirmButton = document.getElementById('move-folder-confirm');
  confirmButton?.addEventListener('click', () => {
    if (tmPickerSelected) confirmMoveToFolder(tmPickerSelected.id, tmPickerSelected.title);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && dialog.style.display === 'block') {
      closeMoveFolderDialog();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initMoveFolderDialog();
  initializeBookmarkDragDrop();
});



/* ============================================================================
 * [书签同步增强]
 * 1. 监听 chrome.bookmarks 的变化（在 Edge 书签管理器里新建/删除/改名/移动），
 *    自动刷新左侧文件夹树 + 当前正在浏览的内容，不需要手动刷新页面。
 * 2. 侧边栏空白处 / 主区域空白处右键 → "新建文件夹"，创建结果直接写回 Edge 书签。
 * ========================================================================== */

let tmBookmarkSyncTimer = null;
let tmBookmarkSyncBound = false;
let tmSuppressSyncUntil = 0;
let tmNewFolderParentId = null;
let tmEmptySpaceMenu = null;

function initializeBookmarkSync() {
  if (tmBookmarkSyncBound) return;
  tmBookmarkSyncBound = true;
  if (!chrome.bookmarks || !chrome.bookmarks.onCreated) return;

  ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered'].forEach((eventName) => {
    try {
      chrome.bookmarks[eventName].addListener(() => scheduleBookmarkSync(eventName));
    } catch (error) {
      console.warn('[bookmark-sync] 无法监听', eventName, error);
    }
  });

  try {
    chrome.bookmarks.onImportEnded.addListener(() => scheduleBookmarkSync('onImportEnded'));
  } catch (error) {
    /* 忽略 */
  }
}

function scheduleBookmarkSync(reason) {
  if (Date.now() < tmSuppressSyncUntil) return;
  // [侧栏书签搜索] 书签有变化时索引作废，下次搜索重新构建
  tmSearchIndex = null;
  if (tmBookmarkSyncTimer) clearTimeout(tmBookmarkSyncTimer);
  tmBookmarkSyncTimer = setTimeout(() => {
    tmBookmarkSyncTimer = null;
    refreshBookmarkUI(reason);
  }, 150);
}

function captureSidebarState() {
  const expanded = [];
  document.querySelectorAll('#categories-list li.folder-item').forEach((li) => {
    const sublist = li.nextElementSibling;
    if (sublist && sublist.tagName === 'UL' && sublist.style.display === 'block') {
      expanded.push(li.dataset.id);
    }
  });
  return expanded;
}

function expandSidebarFolder(folderId) {
  if (!folderId) return;
  const li = document.querySelector(`#categories-list li.folder-item[data-id="${folderId}"]`);
  if (!li) return;
  const sublist = li.nextElementSibling;
  if (!sublist || sublist.tagName !== 'UL') return;
  sublist.style.display = 'block';
  const arrow = li.querySelector('.ml-auto');
  if (arrow) {
    arrow.innerHTML = ICONS.expand_less;
  }
}

// 从 chrome.bookmarks 重新读一次树，并刷新侧边栏 + 当前内容
async function refreshBookmarkUI(reason, options = {}) {
  try {
    const tree = await new Promise((resolve, reject) => {
      chrome.bookmarks.getTree((nodes) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(nodes);
      });
    });

    if (!tree || !tree[0]) return;
    bookmarkTreeNodes = tree;

    const scrollTop = window.scrollY;
    const expandedIds = captureSidebarState();

    const categoriesList = document.getElementById('categories-list');
    if (categoriesList) {
      displayBookmarkCategories(tree[0].children, 0, null, '1');
      // 还原展开状态、当前选中高亮、默认书签星标
      expandedIds.forEach((id) => expandSidebarFolder(id));
      const list = document.getElementById('bookmarks-list');
      const currentParent = list && list.dataset.parentId;
      if (currentParent) selectSidebarFolder(currentParent);
      updateSidebarDefaultBookmarkIndicator();
    }

    if (options.expandFolderId) {
      expandSidebarFolder(options.expandFolderId);
    }

    const list = document.getElementById('bookmarks-list');
    const parentId = list && list.dataset.parentId;
    if (parentId) {
      // 清掉缓存，保证拿到最新的子项
      bookmarksCache.delete(parentId);

      // [侧栏书签搜索] 搜索态下不要切回文件夹视图，直接按当前关键词重算结果
      if (tmSearchActive && tmSearchQuery) {
        await tmRunBookmarkSearch(tmSearchQuery);
      } else {
        await updateBookmarksDisplay(parentId);
      }
      window.scrollTo(0, scrollTop);
    }

    if (options.highlightId) {
      requestAnimationFrame(() => {
        highlightBookmark(options.highlightId);
        const card = document.querySelector(`.bookmark-folder[data-id="${options.highlightId}"]`);
        if (card) card.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    }

    console.log('[bookmark-sync] 已同步:', reason);
  } catch (error) {
    console.warn('[bookmark-sync] 刷新失败:', error);
  }
}

/* ---------- 空白处右键：新建文件夹 ---------- */

function closeEmptySpaceMenu() {
  if (tmEmptySpaceMenu) {
    tmEmptySpaceMenu.remove();
    tmEmptySpaceMenu = null;
  }
}

function showEmptySpaceMenu(x, y, parentId) {
  closeEmptySpaceMenu();

  const menu = document.createElement('div');
  menu.className = 'custom-context-menu tm-empty-space-menu';
  menu.style.display = 'block';
  menu.style.width = '180px';

  // [GitMark] 两个入口：新建书签 / 新建书签文件夹
  const makeMenuItem = (iconSvg, labelKey, onClick) => {
    const item = document.createElement('div');
    item.className = 'custom-context-menu-item';

    const icon = document.createElement('span');
    icon.className = 'icon-svg';
    icon.innerHTML = iconSvg;
    icon.style.cssText = 'margin-right:8px;display:inline-flex;align-items:center;color:var(--primary-color,#f2542d)';
    icon.style.width = '18px';
    icon.style.height = '18px';

    const text = document.createElement('span');
    text.textContent = getLocalizedMessage(labelKey);

    item.style.display = 'flex';
    item.style.alignItems = 'center';
    item.appendChild(icon);
    item.appendChild(text);

    item.addEventListener('click', (event) => {
      event.stopPropagation();
      closeEmptySpaceMenu();
      onClick();
    });
    return item;
  };

  menu.appendChild(makeMenuItem(ICONS.keep, 'newBookmark', () => openNewBookmarkDialog(parentId)));
  menu.appendChild(makeMenuItem(ICONS.add_circle, 'newFolder', () => openNewFolderDialog(parentId)));

  document.body.appendChild(menu);

  // 防止超出视口
  const rect = menu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 8);
  const top = Math.min(y, window.innerHeight - rect.height - 8);
  menu.style.left = `${Math.max(4, left)}px`;
  menu.style.top = `${Math.max(4, top)}px`;

  tmEmptySpaceMenu = menu;
}

function initializeEmptySpaceMenu() {
  if (window.__tmEmptySpaceMenuBound) return;
  window.__tmEmptySpaceMenuBound = true;

  // 捕获阶段处理，卡片/文件夹自己的右键菜单不受影响
  document.addEventListener('contextmenu', (event) => {
    if (event.defaultPrevented) return;
    if (event.target.closest('.card, .custom-context-menu, .modal, input, textarea')) return;

    const inSidebar = !!event.target.closest('#sidebar-container aside');
    const inContent = !!event.target.closest('.bookmarks-container');

    let parentId = null;
    if (inSidebar) {
      // 只处理侧边栏的空白区域，文件夹行不处理
      if (event.target.closest('#categories-list li')) return;
      parentId = '1';
    } else if (inContent) {
      if (event.target.closest('.folder-name, #folder-name')) return;
      const list = document.getElementById('bookmarks-list');
      parentId = (list && list.dataset.parentId) || '1';
    } else {
      return;
    }

    event.preventDefault();
    showEmptySpaceMenu(event.clientX, event.clientY, parentId);
  }, true);

  document.addEventListener('click', (event) => {
    if (tmEmptySpaceMenu && !tmEmptySpaceMenu.contains(event.target)) {
      closeEmptySpaceMenu();
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeEmptySpaceMenu();
  });

  window.addEventListener('blur', closeEmptySpaceMenu);
  window.addEventListener('resize', closeEmptySpaceMenu);
}

/* ---------- 新建文件夹弹窗 ---------- */

function openNewFolderDialog(parentId) {
  const dialog = document.getElementById('tm-new-folder-dialog');
  if (!dialog) return;

  tmNewFolderParentId = parentId || '1';

  const input = document.getElementById('tm-new-folder-name');
  if (input) input.value = '';

  const hint = document.getElementById('tm-new-folder-hint');
  if (hint) hint.textContent = '';

  dialog.style.display = 'block';

  // 提示"将在 XXX 下创建"
  tmBmGet(tmNewFolderParentId).then((nodes) => {
    const parent = nodes && nodes[0];
    if (!parent || !hint) return;
    const text = chrome.i18n.getMessage('newFolderParentHint', [parent.title || '']);
    hint.textContent = text || `将在「${parent.title}」中创建`;
  }).catch(() => {});

  setTimeout(() => {
    if (input) {
      input.focus();
      input.select();
    }
  }, 60);
}

function closeNewFolderDialog() {
  const dialog = document.getElementById('tm-new-folder-dialog');
  if (dialog) dialog.style.display = 'none';
  tmNewFolderParentId = null;
}

async function submitNewFolder() {
  const input = document.getElementById('tm-new-folder-name');
  const title = input ? input.value.trim() : '';
  if (!title) {
    if (input) input.focus();
    return;
  }

  const parentId = tmNewFolderParentId || '1';
  closeNewFolderDialog();

  try {
    const node = await new Promise((resolve, reject) => {
      chrome.bookmarks.create({ parentId, title }, (created) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(created);
      });
    });

    // 自己创建时不再被事件监听重复刷新
    tmSuppressSyncUntil = Date.now() + 800;
    if (tmBookmarkSyncTimer) {
      clearTimeout(tmBookmarkSyncTimer);
      tmBookmarkSyncTimer = null;
    }

    await refreshBookmarkUI('create-folder', {
      expandFolderId: parentId !== '1' ? parentId : null,
      highlightId: node ? node.id : null
    });

    const message = chrome.i18n.getMessage('createFolderSuccess', [title]);
    Utilities.showToast(message || `已新建文件夹「${title}」`);
  } catch (error) {
    console.error('[bookmark-sync] 新建文件夹失败:', error);
    Utilities.showToast(chrome.i18n.getMessage('createFolderFailed') || '新建文件夹失败');
  }
}

function initializeNewFolderDialog() {
  const dialog = document.getElementById('tm-new-folder-dialog');
  if (!dialog || dialog.dataset.tmBound === '1') return;
  dialog.dataset.tmBound = '1';

  dialog.querySelector('.tm-new-folder-close')?.addEventListener('click', closeNewFolderDialog);
  dialog.querySelector('#tm-new-folder-cancel')?.addEventListener('click', closeNewFolderDialog);
  dialog.querySelector('#tm-new-folder-confirm')?.addEventListener('click', submitNewFolder);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeNewFolderDialog();
  });

  const input = document.getElementById('tm-new-folder-name');
  input?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitNewFolder();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeNewFolderDialog();
    }
  });
}

/* ---------- [GitMark] 空白处右键：新建书签 ---------- */

let tmNewBookmarkParentId = null;

function openNewBookmarkDialog(parentId) {
  const dialog = document.getElementById('tm-new-bookmark-dialog');
  if (!dialog) return;

  tmNewBookmarkParentId = parentId || '1';

  const titleInput = document.getElementById('tm-new-bookmark-title');
  const urlInput = document.getElementById('tm-new-bookmark-url');
  if (titleInput) titleInput.value = '';
  if (urlInput) urlInput.value = '';

  const hint = document.getElementById('tm-new-bookmark-hint');
  if (hint) hint.textContent = '';

  dialog.style.display = 'block';

  tmBmGet(tmNewBookmarkParentId).then((nodes) => {
    const parent = nodes && nodes[0];
    if (!parent || !hint) return;
    const text = chrome.i18n.getMessage('newBookmarkParentHint', [parent.title || '']);
    hint.textContent = text || `将在「${parent.title}」中创建`;
  }).catch(() => {});

  setTimeout(() => {
    if (titleInput) {
      titleInput.focus();
      titleInput.select();
    }
  }, 60);
}

function closeNewBookmarkDialog() {
  const dialog = document.getElementById('tm-new-bookmark-dialog');
  if (dialog) dialog.style.display = 'none';
  tmNewBookmarkParentId = null;
}

async function submitNewBookmark() {
  const titleInput = document.getElementById('tm-new-bookmark-title');
  const urlInput = document.getElementById('tm-new-bookmark-url');
  const title = titleInput ? titleInput.value.trim() : '';
  let url = urlInput ? urlInput.value.trim() : '';

  if (!title) {
    if (titleInput) titleInput.focus();
    return;
  }
  if (!url) {
    if (urlInput) urlInput.focus();
    return;
  }

  // 没写协议时默认按 https 处理，让用户可以直接粘贴 example.com
  if (!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(url)) url = `https://${url}`;

  try {
    // 用 URL 构造器做一次合法性校验
    new URL(url);
  } catch (error) {
    Utilities.showToast(chrome.i18n.getMessage('invalidBookmarkUrl') || '请输入有效的网址');
    if (urlInput) urlInput.focus();
    return;
  }

  const parentId = tmNewBookmarkParentId || '1';
  closeNewBookmarkDialog();

  try {
    const node = await new Promise((resolve, reject) => {
      chrome.bookmarks.create({ parentId, title, url }, (created) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(created);
      });
    });

    // 自己创建时不再被事件监听重复刷新
    tmSuppressSyncUntil = Date.now() + 800;
    if (tmBookmarkSyncTimer) {
      clearTimeout(tmBookmarkSyncTimer);
      tmBookmarkSyncTimer = null;
    }

    await refreshBookmarkUI('create-bookmark', {
      expandFolderId: parentId !== '1' ? parentId : null,
      highlightId: node ? node.id : null
    });

    const message = chrome.i18n.getMessage('createBookmarkSuccess', [title]);
    Utilities.showToast(message || `已新建书签「${title}」`);
  } catch (error) {
    console.error('[bookmark-sync] 新建书签失败:', error);
    Utilities.showToast(chrome.i18n.getMessage('createBookmarkFailed') || '新建书签失败');
  }
}

function initializeNewBookmarkDialog() {
  const dialog = document.getElementById('tm-new-bookmark-dialog');
  if (!dialog || dialog.dataset.tmBound === '1') return;
  dialog.dataset.tmBound = '1';

  dialog.querySelector('.tm-new-bookmark-close')?.addEventListener('click', closeNewBookmarkDialog);
  dialog.querySelector('#tm-new-bookmark-cancel')?.addEventListener('click', closeNewBookmarkDialog);
  dialog.querySelector('#tm-new-bookmark-confirm')?.addEventListener('click', submitNewBookmark);

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeNewBookmarkDialog();
  });

  [document.getElementById('tm-new-bookmark-title'), document.getElementById('tm-new-bookmark-url')]
    .filter(Boolean)
    .forEach((input) => {
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          submitNewBookmark();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closeNewBookmarkDialog();
        }
      });
    });
}

/* ============================================================================
 * [侧栏书签搜索]
 * 左侧栏顶部搜索框：对已收藏书签的「标题 / 网址 / 所在文件夹路径」做模糊匹配，
 * 关键词按空格拆成多个词，每个词都要命中（AND），命中结果按所属文件夹分组
 * 显示在主区域；清空关键词恢复原来的文件夹视图；无结果显示空状态提示。
 * ========================================================================== */

const TM_SEARCH_LIMIT = 200;     // 最多渲染多少条书签结果（防止上万条时卡顿）
const TM_SEARCH_FOLDER_LIMIT = 12; // 最多渲染多少个"匹配的文件夹"

const TM_SEARCH_SVG = {
  large: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" width="24" height="24" fill="currentColor"><path d="M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z"/></svg>'
};

let tmSearchActive = false;
let tmSearchQuery = '';
let tmSearchTimer = null;
let tmSearchIndex = null;          // { bookmarks: [...], folders: [...] }
let tmSearchIndexPromise = null;

function tmSearchMsg(key, substitutions) {
  try {
    return chrome.i18n.getMessage(key, substitutions) || key;
  } catch (error) {
    return key;
  }
}

/* ---------- 索引与匹配 ---------- */

function tmBuildSearchIndex() {
  if (tmSearchIndexPromise) return tmSearchIndexPromise;

  tmSearchIndexPromise = new Promise((resolve) => {
    if (!chrome.bookmarks || !chrome.bookmarks.getTree) {
      resolve({ bookmarks: [], folders: [] });
      return;
    }

    chrome.bookmarks.getTree((tree) => {
      if (chrome.runtime.lastError || !tree || !tree[0]) {
        resolve({ bookmarks: [], folders: [] });
        return;
      }

      const bookmarks = [];
      const folders = [];

      const walk = (node, pathTitles) => {
        const currentPath = node.title ? pathTitles.concat(node.title) : pathTitles;

        (node.children || []).forEach((child) => {
          const parentFolders = currentPath.join(' ');

          if (child.url) {
            // 备注 / 标签字段：GitMark 目前没有，但若将来（或第三方同步）带上这些字段，
            // 这里会自动纳入搜索范围
            const extraFields = [child.note, child.notes, child.tags, child.description]
              .filter(Boolean)
              .join(' ');

            let decodedUrl = child.url;
            try {
              decodedUrl = decodeURIComponent(child.url);
            } catch (error) {
              /* 个别 url 可能含非法转义，忽略 */
            }

            bookmarks.push({
              node: child,
              titleText: String(child.title || '').toLowerCase(),
              haystack: [child.title, child.url, decodedUrl, parentFolders, extraFields]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
            });
          } else {
            folders.push({
              node: child,
              titleText: String(child.title || '').toLowerCase(),
              haystack: [child.title, parentFolders].filter(Boolean).join(' ').toLowerCase()
            });
            walk(child, currentPath);
          }
        });
      };

      walk(tree[0], []);

      tmSearchIndex = { bookmarks, folders };
      tmSearchIndexPromise = null;
      resolve(tmSearchIndex);
    });
  });

  return tmSearchIndexPromise;
}

function tmTokenize(keyword) {
  return String(keyword || '')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

// 子序列匹配：让 "bkmk" 也能命中 "Bookmark"（只对标题启用，避免网址误命中）
function tmIsSubsequence(needle, haystack) {
  if (!needle || !haystack) return false;
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack[j] === needle[i]) i++;
  }
  return i === needle.length;
}

function tmMatchesTokens(item, tokens) {
  return tokens.every((token) =>
    item.haystack.includes(token) ||
    (token.length >= 2 && tmIsSubsequence(token, item.titleText))
  );
}

/* ---------- 渲染 ---------- */

function tmGetFolderTitle(folderId) {
  if (!folderId || !tmSearchIndex) return '';
  const found = tmSearchIndex.folders.find((item) => item.node.id === folderId);
  return found ? found.node.title || '' : '';
}

function tmRenderSearchSummary(keyword, bookmarkCount, folderCount, truncated) {
  const folderName = document.getElementById('folder-name');
  if (!folderName) return;

  const wrap = document.createElement('div');
  wrap.className = 'tm-search-summary';

  const label = document.createElement('span');
  label.textContent = tmSearchMsg('sidebarSearchResults');

  const keywordChip = document.createElement('span');
  keywordChip.className = 'tm-search-summary-keyword';
  keywordChip.textContent = keyword;

  const count = document.createElement('span');
  count.textContent = tmSearchMsg('sidebarSearchSummary', [
    String(bookmarkCount),
    String(folderCount)
  ]);

  wrap.appendChild(label);
  wrap.appendChild(keywordChip);
  wrap.appendChild(count);

  if (truncated) {
    const more = document.createElement('span');
    more.className = 'tm-search-summary-more';
    more.textContent = tmSearchMsg('sidebarSearchTruncated', [String(TM_SEARCH_LIMIT)]);
    wrap.appendChild(more);
  }

  folderName.innerHTML = '';
  folderName.appendChild(wrap);
}

function tmCreateSearchSectionLabel(text) {
  const label = document.createElement('div');
  label.className = 'tm-search-section';
  label.textContent = text;
  return label;
}

function tmCreateSearchEmptyState() {
  const wrap = document.createElement('div');
  wrap.className = 'tm-search-empty';

  const icon = document.createElement('span');
  icon.className = 'tm-search-empty-icon';
  icon.innerHTML = TM_SEARCH_SVG.large;

  const title = document.createElement('div');
  title.className = 'tm-search-empty-title';
  title.textContent = tmSearchMsg('sidebarSearchEmptyTitle');

  const hint = document.createElement('div');
  hint.className = 'tm-search-empty-hint';
  hint.textContent = tmSearchMsg('sidebarSearchEmptyHint');

  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'tm-search-empty-reset';
  reset.textContent = tmSearchMsg('sidebarSearchClear');
  reset.addEventListener('click', () => {
    tmSetSearchInputValue('');
    tmExitSearchMode();
    const input = document.getElementById('sidebar-search-input');
    if (input) input.focus();
  });

  wrap.appendChild(icon);
  wrap.appendChild(title);
  wrap.appendChild(hint);
  wrap.appendChild(reset);
  return wrap;
}

async function tmRunBookmarkSearch(keyword) {
  const list = document.getElementById('bookmarks-list');
  if (!list) return;

  const query = String(keyword || '').trim();
  const tokens = tmTokenize(query);
  if (!tokens.length) return;

  tmSearchActive = true;
  tmSearchQuery = query;

  const index = await tmBuildSearchIndex();
  // 等待期间关键词变了，交给后面那次渲染
  if (query !== tmSearchQuery) return;

  const matchedBookmarks = [];
  for (const item of index.bookmarks) {
    if (tmMatchesTokens(item, tokens)) matchedBookmarks.push(item.node);
  }

  const matchedFolders = [];
  for (const item of index.folders) {
    if (tmMatchesTokens(item, tokens)) matchedFolders.push(item.node);
  }

  const truncated = matchedBookmarks.length > TM_SEARCH_LIMIT;
  const shownBookmarks = matchedBookmarks.slice(0, TM_SEARCH_LIMIT);
  const shownFolders = matchedFolders.slice(0, TM_SEARCH_FOLDER_LIMIT);

  const fragment = document.createDocumentFragment();

  if (!matchedBookmarks.length && !matchedFolders.length) {
    fragment.appendChild(tmCreateSearchEmptyState());
  } else {
    if (shownFolders.length) {
      fragment.appendChild(tmCreateSearchSectionLabel(tmSearchMsg('sidebarSearchMatchingFolders')));
      shownFolders.forEach((folder, index2) => {
        const card = createFolderCard(folder, index2);
        // 点文件夹时先退出搜索态（捕获阶段，抢在卡片自己的跳转逻辑之前）
        card.addEventListener('click', () => {
          tmExitSearchMode({ rerender: false });
        }, true);
        fragment.appendChild(card);
      });
    }

    if (shownBookmarks.length) {
      // 按所属文件夹分组，保持书签栏原来的顺序
      const groups = new Map();
      shownBookmarks.forEach((bookmark) => {
        if (!groups.has(bookmark.parentId)) groups.set(bookmark.parentId, []);
        groups.get(bookmark.parentId).push(bookmark);
      });

      let cardIndex = 0;
      groups.forEach((items, parentId) => {
        if (groups.size > 1 || shownFolders.length) {
          const folderTitle = tmGetFolderTitle(parentId) || tmSearchMsg('sidebarSearchBookmarks');
          fragment.appendChild(tmCreateSearchSectionLabel(folderTitle));
        }
        items.forEach((bookmark) => {
          const card = createBookmarkCard(bookmark, cardIndex++);
          fragment.appendChild(card);
        });
      });
    }
  }

  const container = document.querySelector('.bookmarks-container');
  if (container) container.classList.remove('loaded');

  list.innerHTML = '';
  list.appendChild(fragment);

  tmRenderSearchSummary(query, matchedBookmarks.length, matchedFolders.length, truncated);

  if (container) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => container.classList.add('loaded'));
    });
  }
}

/* ---------- 状态切换 ---------- */

function tmSetSearchInputValue(value) {
  const input = document.getElementById('sidebar-search-input');
  const box = document.getElementById('sidebar-search');
  if (!input) return;
  input.value = value;
  if (box) box.classList.toggle('has-value', input.value.trim().length > 0);
}

function tmExitSearchMode(options = {}) {
  const { rerender = true, clearInput = true } = options;

  const wasActive = tmSearchActive || tmSearchQuery;
  tmSearchActive = false;
  tmSearchQuery = '';
  if (tmSearchTimer) {
    clearTimeout(tmSearchTimer);
    tmSearchTimer = null;
  }
  if (clearInput) tmSetSearchInputValue('');

  if (!wasActive || !rerender) return;

  const list = document.getElementById('bookmarks-list');
  const parentId = (list && list.dataset.parentId) || '1';
  if (typeof updateBookmarksDisplay === 'function') {
    updateBookmarksDisplay(parentId);
  }
  if (typeof updateFolderName === 'function') {
    updateFolderName(parentId);
  }
}

function tmScheduleSearch(value) {
  if (tmSearchTimer) clearTimeout(tmSearchTimer);

  const query = String(value || '').trim();
  if (!query) {
    tmExitSearchMode();
    return;
  }

  // 输入过程中先标记为搜索态，避免同步刷新把结果顶掉
  tmSearchActive = true;
  tmSearchQuery = query;

  tmSearchTimer = setTimeout(() => {
    tmSearchTimer = null;
    tmRunBookmarkSearch(query);
  }, 120);
}

/* ---------- 初始化 ---------- */

function initializeSidebarSearch() {
  const box = document.getElementById('sidebar-search');
  const input = document.getElementById('sidebar-search-input');
  if (!box || !input || box.dataset.tmBound === '1') return;
  box.dataset.tmBound = '1';

  const syncClear = () => {
    box.classList.toggle('has-value', input.value.trim().length > 0);
  };

  input.addEventListener('input', () => {
    syncClear();
    tmScheduleSearch(input.value);
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      tmSetSearchInputValue('');
      tmExitSearchMode();
      input.blur();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      // 回车直接打开第一个命中结果，符合搜索框的常规预期
      const first = document.querySelector('#bookmarks-list .bookmark-card');
      if (first) first.click();
    }
  });

  const clearButton = document.getElementById('sidebar-search-clear');
  if (clearButton) {
    clearButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      tmSetSearchInputValue('');
      tmExitSearchMode();
      input.focus();
    });
  }

  // 点侧边栏文件夹 / 结果里的文件夹卡片 = 离开搜索，进入正常浏览
  document.addEventListener('click', (event) => {
    if (!tmSearchActive) return;

    const folderItem = event.target.closest('#categories-list li.folder-item');
    const folderCard = event.target.closest('#bookmarks-list .bookmark-folder');
    const target = folderItem || folderCard;
    if (!target) return;

    const folderId = target.dataset.id;
    tmExitSearchMode({ rerender: false });
    if (folderId && typeof updateFolderName === 'function') {
      updateFolderName(folderId);
    }
  }, true);

  syncClear();
}

document.addEventListener('DOMContentLoaded', () => {
  initializeBookmarkSync();
  initializeEmptySpaceMenu();
  initializeNewFolderDialog();
  initializeNewBookmarkDialog();
  initializeSidebarSearch();
});
