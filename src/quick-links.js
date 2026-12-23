import { ICONS } from './icons.js';

document.addEventListener('DOMContentLoaded', function () {
  const quickLinksContainer = document.getElementById('quick-links');

  // [v1.253] 网站推荐布局：1 排 10 个 / 2 排每排 10 个
  function getLayout() {
    return new Promise((resolve) => {
      chrome.storage.sync.get({ quickLinksLayout: '1x10' }, (result) => {
        resolve(result.quickLinksLayout === '2x10'
          ? { mode: '2x10', max: 20, perRow: 10 }
          : { mode: '1x10', max: 10, perRow: 10 });
      });
    });
  }

  function applyLayoutClass(layout) {
    if (quickLinksContainer) {
      quickLinksContainer.classList.toggle('tm-ql-two-rows', layout.mode === '2x10');
      quickLinksContainer.dataset.tmLayout = layout.mode;
    }
  }

  // [v1.257] 推荐网站：用户手动添加的站点（书签右键「添加到推荐网站」）+ 全新安装默认推荐
  const CUSTOM_QUICK_LINKS_KEY = 'tmCustomQuickLinks';
  const QUICK_LINKS_SEEDED_KEY = 'tmQuickLinksSeeded';
  const DEFAULT_QUICK_LINKS = [
    { name: '牛马工具社', url: 'https://nmtool.top', icon: 'images/nmtool-avatar.png' },
    { name: 'Loomy AI工作搭子', url: 'https://loomy.cgref.cn/nmtool' }
  ];
  const DEFAULT_NMTOOL_ICON = 'images/nmtool-avatar.png';

  function normalizeQuickUrl(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    try { return new URL(value).href; } catch (error) { return value; }
  }

  function getCustomQuickLinks() {
    return new Promise((resolve) => {
      chrome.storage.sync.get({ [CUSTOM_QUICK_LINKS_KEY]: [] }, (result) => {
        const list = result[CUSTOM_QUICK_LINKS_KEY];
        resolve(Array.isArray(list) ? list : []);
      });
    });
  }

  function setCustomQuickLinks(list) {
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [CUSTOM_QUICK_LINKS_KEY]: list }, resolve);
    });
  }

  // 首次安装且没有任何推荐网站痕迹时写入默认推荐；老用户只补标记，不打扰
  async function ensureSeededQuickLinks() {
    const state = await new Promise((resolve) => {
      chrome.storage.sync.get([QUICK_LINKS_SEEDED_KEY, CUSTOM_QUICK_LINKS_KEY, 'quickLinkOrder'], resolve);
    });
    if (state[QUICK_LINKS_SEEDED_KEY]) {
      // 已播种过：为已存在的默认「牛马工具社」补上内置头像（老标记升级，不影响用户自行编辑过的条目）
      const list = state[CUSTOM_QUICK_LINKS_KEY];
      if (Array.isArray(list) && list.length) {
        let changed = false;
        const next = list.map((item) => {
          if (item && !item.icon && normalizeQuickUrl(item.url) === normalizeQuickUrl('https://nmtool.top')) {
            changed = true;
            return { ...item, icon: DEFAULT_NMTOOL_ICON };
          }
          return item;
        });
        if (changed) await setCustomQuickLinks(next);
      }
      return;
    }
    const hasCustom = Array.isArray(state[CUSTOM_QUICK_LINKS_KEY]) && state[CUSTOM_QUICK_LINKS_KEY].length > 0;
    const hasOrder = Array.isArray(state.quickLinkOrder) && state.quickLinkOrder.length > 0;
    if (!hasCustom && !hasOrder) {
      await setCustomQuickLinks(DEFAULT_QUICK_LINKS.map((item) => (
        item.icon ? { name: item.name, url: item.url, icon: item.icon } : { name: item.name, url: item.url }
      )));
    }
    await new Promise((resolve) => chrome.storage.sync.set({ [QUICK_LINKS_SEEDED_KEY]: true }, resolve));
  }

  async function buildCustomShortcuts() {
    const list = await getCustomQuickLinks();
    const out = [];
    const seen = new Set();
    list.forEach((item) => {
      if (!item || !item.url || tmIsInternalUrl(item.url)) return;
      const norm = normalizeQuickUrl(item.url);
      if (!norm || seen.has(norm)) return;
      seen.add(norm);
      const hasBuiltInLogo = !!item.icon;
      out.push({
        name: item.name || getSiteName('', item.url),
        url: item.url,
        favicon: hasBuiltInLogo ? chrome.runtime.getURL(item.icon) : faviconURL(item.url),
        logo: hasBuiltInLogo,
        custom: true
      });
    });
    return out;
  }

  // [v1.253] 固定网站 + 自定义排序
  function getQuickLinkOrder() {
    return new Promise((resolve) => {
      chrome.storage.sync.get({ quickLinkOrder: [] }, (result) => resolve(result.quickLinkOrder || []));
    });
  }

  function sortBySavedOrder(shortcuts, order) {
    const position = new Map(order.map((url, index) => [url, index]));
    return shortcuts
      .map((site, index) => ({ site, index }))
      .sort((a, b) => {
        const pa = position.has(a.site.url) ? position.get(a.site.url) : Number.MAX_SAFE_INTEGER;
        const pb = position.has(b.site.url) ? position.get(b.site.url) : Number.MAX_SAFE_INTEGER;
        return pa === pb ? a.index - b.index : pa - pb;
      })
      .map(entry => entry.site);
  }

  function invalidateQuickLinksCache() {
    quickLinksCache.data = null;
    quickLinksCache.timestamp = 0;
    try { localStorage.removeItem('quickLinksCache'); } catch (error) { /* ignore */ }
  }

  // 添加快捷链接专用的状态变量
  let quickLinkToDelete = null;

  function faviconURL(u) {
    const url = new URL(chrome.runtime.getURL("/_favicon/"));
    url.searchParams.set("pageUrl", u);
    url.searchParams.set("size", "32");
    url.searchParams.set("cache", "1");
    return url.toString();
  }

  function getSiteName(title, url) {
    const MAX_WIDTH_EN = 16; // 英文最大宽度
    const MAX_WIDTH_CN = 14; // 中文最大宽度（允许7个中文字符）
    const MAX_WIDTH_MIXED = 15; // 混合语言最大宽度

    function getVisualWidth(str) {
        return str.split('').reduce((width, char) => {
            return width + (/[\u4e00-\u9fa5]/.test(char) ? 2 : 1);
        }, 0);
    }

    function cleanTitle(title) {
        if (!title || typeof title !== 'string') return '';
        
        // 移除常见的无用后缀
        title = title.replace(/\s*[-|·:]\s*.*$/, '');
        
        // 移除常见的网站后缀保留有效的标题部分
        title = title.replace(/\s*(官方网站|首页|网|网站|官网)$/, '');
        
        // 如果标题太长，尝试提取品牌名
        if (title.length > 20) {
            const parts = title.split(/\s+/);
            title = parts.length > 1 ? parts.slice(0, 2).join(' ') : title.substring(0, 20);
        }
        
        // 如果清理后仍为空，返回原始标题的某种变体
        const cleanedTitle = title.trim();
        if (cleanedTitle === '') {
            return title;
        }
        
        return cleanedTitle;
    }

    title = cleanTitle(title);

    // 处理标题
    if (title && title.trim() !== '') {
        const visualWidth = getVisualWidth(title);
        const chineseCharCount = (title.match(/[\u4e00-\u9fa5]/g) || []).length;
        const chineseRatio = chineseCharCount / title.length;

        let maxWidth;
        if (chineseRatio === 0) {
            maxWidth = MAX_WIDTH_EN;
        } else if (chineseRatio === 1) {
            maxWidth = MAX_WIDTH_CN;
        } else {
            maxWidth = Math.round(MAX_WIDTH_MIXED * (1 - chineseRatio) + MAX_WIDTH_CN * chineseRatio / 2);
        }

        if (visualWidth > maxWidth) {
            let truncated = '';
            let currentWidth = 0;
            for (let char of title) {
                const charWidth = /[\u4e00-\u9fa5]/.test(char) ? 2 : 1;
                if (currentWidth + charWidth > maxWidth) break;
                truncated += char;
                currentWidth += charWidth;
            }
            return truncated; // 返回截断后的标题
        }
        return title; // 返回清理后的标题
    } else {
        // 处理 URL
        try {
            const hostname = new URL(url).hostname;
            let name = hostname.replace(/^www\./, '').split('.')[0];
            name = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ');
            return getVisualWidth(name) > MAX_WIDTH_EN ? name.substring(0, MAX_WIDTH_EN) : name;
        } catch (error) {
            return 'Unknown Site';
        }
    }
  }

  // 获取固定的快捷方式
  // 更新固定的快捷方式
  // 智能排序历史记录
  function sortHistoryItems(items) {
    const now = new Date().getTime();
    const DAY_IN_MS = 24 * 60 * 60 * 1000;
    const MONTH_IN_MS = 30 * DAY_IN_MS;
    const WEEK_IN_MS = 7 * 24 * 60 * 60 * 1000; // 一周的毫秒数

    // 创建一个 Map 来存储每个主域名的访问信息
    const domainVisits = new Map();

    // 计算每个域名的访问次数和最后访问时间，同时保存主页面和子页面信息
    items.forEach(item => {
      const url = new URL(item.url);
      const domain = url.hostname;
      const path = url.pathname + url.search;
      
      if (!domainVisits.has(domain)) {
        domainVisits.set(domain, { 
          totalCount: 0, 
          lastVisit: 0,
          mainPage: null,
          lastSubPage: null,
          subPages: new Map()
        });
      }

      const domainInfo = domainVisits.get(domain);
      domainInfo.totalCount += 1;
      
      if (item.lastVisitTime > domainInfo.lastVisit) {
        domainInfo.lastVisit = item.lastVisitTime;
      }

      // 使用新的更新逻辑
      updateDomainPageInfo(domainInfo, item);
    });

    // 将 Map 转换为数组并排序
    return Array.from(domainVisits.entries())
      .map(([domain, info]) => {
        // 优先选择主页面，如果没有主页面则选择最后访问的子页面
        const representativeItem = info.mainPage || info.lastSubPage;
        
        if (!representativeItem) return null; // 跳过没有有效项目的域名

        return {
          domain: domain,
          url: representativeItem.url,
          title: representativeItem.title,
          lastVisitTime: info.lastVisit,
          visitCount: info.totalCount
        };
      })
      .filter(item => item !== null) // 移除空项
      .sort((a, b) => {
        const recencyScoreA = Math.exp(-(now - a.lastVisitTime) / WEEK_IN_MS);
        const recencyScoreB = Math.exp(-(now - b.lastVisitTime) / WEEK_IN_MS);
        const frequencyScoreA = Math.log(a.visitCount + 1);
        const frequencyScoreB = Math.log(b.visitCount + 1);
        const scoreA = recencyScoreA * 0.45 + frequencyScoreA * 0.55;
        const scoreB = recencyScoreB * 0.45 + frequencyScoreB * 0.55;
        return scoreB - scoreA;
      });
  }

  // 1. 添加缓存机制
  const quickLinksCache = {
    data: null,
    timestamp: 0,
    maxAge: 5 * 60 * 1000, // 5分钟缓存
    
    isValid() {
      return this.data && (Date.now() - this.timestamp < this.maxAge);
    },
    
    set(data) {
      this.data = data;
      this.timestamp = Date.now();
      // 将数据保存到 localStorage
      localStorage.setItem('quickLinksCache', JSON.stringify({
        data: data,
        timestamp: this.timestamp
      }));
    },
    
    load() {
      const cached = localStorage.getItem('quickLinksCache');
      if (cached) {
        const { data, timestamp } = JSON.parse(cached);
        this.data = data;
        this.timestamp = timestamp;
      }
    }
  };

  // 2. 优化生成快速链接函数
  // [v1.253] 过滤浏览器内部页面 / 扩展自身页面，避免"新标签页"这类噪声出现在推荐里
  function tmIsInternalUrl(url) {
    if (!url || typeof url !== 'string') return true;
    const lower = url.toLowerCase();
    if (/^(chrome|edge|about|chrome-extension|moz-extension|view-source):/.test(lower)) return true;
    try {
      if (lower.startsWith(chrome.runtime.getURL('').toLowerCase())) return true;
    } catch (error) { /* ignore */ }
    return false;
  }

  async function generateQuickLinks() {
    const layout = await getLayout();
    applyLayoutClass(layout);
    const maxDisplay = layout.max;
    const savedOrder = await getQuickLinkOrder();

    // 首先尝试使用缓存数据快速渲染
    if (quickLinksCache.isValid()) {
      renderQuickLinks(sortBySavedOrder(quickLinksCache.data, savedOrder));

      // 在后台更新缓存
      updateQuickLinksCache();
      return;
    }

    // 如果没有有效缓存，则正常加载
    const blacklist = await getBlacklist();
    
    // 添加搜索引擎域名到黑名单
    const searchEngineDomains = [
      'kimi.moonshot.cn',
      'www.doubao.com',
      'chatgpt.com',
      'felo.ai',
      'metaso.cn',
      'www.google.com',
      'cn.bing.com',
      'www.baidu.com',
      'www.sogou.com',
      'www.so.com',
      'www.360.cn',
      'chrome-extension://amkgcblhdallfcijnbmjahooalabjaao'  // 添加扩展自身的URL
    ];

    // 将搜索引擎域名添加到黑名单
    for (const domain of searchEngineDomains) {
      if (!blacklist.includes(domain)) {
        await addToBlacklist(domain);
      }
    }

    // 重新获取更新后的黑名单
    const updatedBlacklist = await getBlacklist();
    // [v1.257] 手动添加 / 默认推荐 永远排在最前
    const customShortcuts = await buildCustomShortcuts();

    const oneMonthAgo = new Date();
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);

    chrome.history.search({ 
      text: '', 
      startTime: oneMonthAgo.getTime(),
      maxResults: 1000
    }, function (historyItems) {
      const sortedHistory = sortHistoryItems(historyItems);
      const uniqueDomains = new Set();
      const seenUrls = new Set();
      const allShortcuts = [];

      customShortcuts.forEach((site) => {
        try { uniqueDomains.add(new URL(site.url).hostname); } catch (error) { /* ignore */ }
        seenUrls.add(normalizeQuickUrl(site.url));
        if (allShortcuts.length < maxDisplay) allShortcuts.push(site);
      });

      // 按近一个月的访问记录生成推荐站点
      for (const item of sortedHistory) {
        if (tmIsInternalUrl(item.url)) continue;
        if (seenUrls.has(normalizeQuickUrl(item.url))) continue;
        const domain = new URL(item.url).hostname;
        if (!uniqueDomains.has(domain) && allShortcuts.length < maxDisplay && !updatedBlacklist.includes(domain)) {
          uniqueDomains.add(domain);
          allShortcuts.push({
            name: getSiteName(item.title, item.url),
            url: item.url,
            favicon: faviconURL(item.url)
          });
        }
      }

      renderQuickLinks(sortBySavedOrder(allShortcuts, savedOrder));
      
    });
  }

  // 3. 添加后台更新缓存的函数
  async function updateQuickLinksCache() {
    const layout = await getLayout();
    applyLayoutClass(layout);
    const maxDisplay = layout.max;
    const savedOrder = await getQuickLinkOrder();
    
    // 重新获取更新后的黑名单
    const updatedBlacklist = await getBlacklist();
    const customShortcuts = await buildCustomShortcuts();

    const oneMonthAgo = new Date();
    oneMonthAgo.setMonth(oneMonthAgo.getMonth() - 1);

    chrome.history.search({ 
      text: '', 
      startTime: oneMonthAgo.getTime(),
      maxResults: 1000
    }, function (historyItems) {
      const sortedHistory = sortHistoryItems(historyItems);
      const uniqueDomains = new Set();
      const seenUrls = new Set();
      const allShortcuts = [];

      customShortcuts.forEach((site) => {
        try { uniqueDomains.add(new URL(site.url).hostname); } catch (error) { /* ignore */ }
        seenUrls.add(normalizeQuickUrl(site.url));
        if (allShortcuts.length < maxDisplay) allShortcuts.push(site);
      });

      for (const item of sortedHistory) {
        if (tmIsInternalUrl(item.url)) continue;
        if (seenUrls.has(normalizeQuickUrl(item.url))) continue;
        const domain = new URL(item.url).hostname;
        if (!uniqueDomains.has(domain) && allShortcuts.length < maxDisplay && !updatedBlacklist.includes(domain)) {
          uniqueDomains.add(domain);
          allShortcuts.push({
            name: getSiteName(item.title, item.url),
            url: item.url,
            favicon: faviconURL(item.url)
          });
        }
      }

      // 更新缓存
      quickLinksCache.set(sortBySavedOrder(allShortcuts, savedOrder));
    });
  }

  // [v1.253] favicon 无法识别时，用网站名文字填充图标（自动优化字数）
  function getLetterIconText(name, url) {
    const clean = String(name || '').trim();
    if (/[\u4e00-\u9fa5]/.test(clean)) {
      const cn = clean.replace(/[^\u4e00-\u9fa5]/g, '');
      return cn.slice(0, 2) || '网站';
    }
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      return host.slice(0, 2).toUpperCase();
    } catch (error) {
      return (clean.slice(0, 2) || 'WEB').toUpperCase();
    }
  }

  function colorFromString(text) {
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
    return `hsl(${Math.abs(hash) % 360} 68% 46%)`;
  }

  // 3. 优化渲染函数，使用 DocumentFragment 减少重排
  function renderQuickLinks(shortcuts) {
    const quickLinksContainer = document.getElementById('quick-links');
    const fragment = document.createDocumentFragment();
    
    quickLinksContainer.innerHTML = '';

    // 渲染实际的快捷链接
    shortcuts.forEach((site) => {
      const linkItem = document.createElement('div');
      linkItem.className = 'quick-link-item-container';
      linkItem.dataset.url = site.url;

      const link = document.createElement('a');
      link.href = site.url;
      link.className = 'quick-link-item';
      
      // 修改点击事件处理
      link.addEventListener('click', async function(event) {
        event.preventDefault();
        
        try {
          // 通过页面文件名判断环境
          const isSidePanel = window.location.pathname.endsWith('sidepanel.html');

          console.log('[Quick Link Click] Starting...', {
            url: site.url,
            currentUrl: window.location.href,
            isSidePanel: isSidePanel
          });

          if (isSidePanel) {
            console.log('[Quick Link Click] Opening in Side Panel mode');
            // 获取侧边栏模式下的链接打开方式设置
            chrome.storage.sync.get(['sidepanelOpenInNewTab', 'sidepanelOpenInSidepanel'], (result) => {
              // 默认在新标签页中打开
              const openInNewTab = result.sidepanelOpenInNewTab !== false;
              const openInSidepanel = result.sidepanelOpenInSidepanel === true;
              
              console.log('[Quick Link Click] Side Panel settings:', {
                openInNewTab: openInNewTab,
                openInSidepanel: openInSidepanel
              });
              
              if (openInSidepanel) {
                // 在侧边栏内打开链接
                console.log('[Quick Link Click] Opening in Side Panel iframe');
                // 使用 SidePanelManager 加载 URL
                try {
                  // 检查 SidePanelManager 是否已定义
                  if (typeof SidePanelManager === 'undefined') {
                    // 如果未定义，则创建一个简单的加载函数
                    console.log('[Quick Link Click] SidePanelManager not defined, using fallback method');
                    const sidePanelContent = document.getElementById('side-panel-content');
                    const sidePanelIframe = document.getElementById('side-panel-iframe');
                    
                    if (sidePanelContent && sidePanelIframe) {
                      sidePanelContent.style.display = 'block';
                      sidePanelIframe.src = site.url;
                      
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
                      console.error('[Quick Link Click] Side panel elements not found, falling back to new tab');
                      chrome.tabs.create({
                        url: site.url,
                        active: true
                      });
                    }
                  } else if (window.sidePanelManager) {
                    window.sidePanelManager.loadUrl(site.url);
                  } else {
                    // 如果 SidePanelManager 已定义但实例不存在，创建一个新实例
                    window.sidePanelManager = new SidePanelManager();
                    window.sidePanelManager.loadUrl(site.url);
                  }
                } catch (error) {
                  console.error('[Quick Link Click] Error using SidePanelManager:', error);
                  // 出错时回退到在新标签页中打开
                  chrome.tabs.create({
                    url: site.url,
                    active: true
                  });
                }
              } else if (openInNewTab) {
                // 在新标签页中打开
                chrome.tabs.create({
                  url: site.url,
                  active: true
                }).then(tab => {
                  console.log('[Quick Link Click] Tab created successfully:', tab);
                }).catch(error => {
                  console.error('[Quick Link Click] Failed to create tab:', error);
                });
              }
            });
          } else {
            console.log('[Quick Link Click] Opening in Main Window mode');
            // 在主页面中根据设置决定打开方式
            chrome.storage.sync.get(['openInNewTab'], (result) => {
              console.log('[Quick Link Click] Settings check:', {
                openInNewTab: result.openInNewTab
              });
              if (result.openInNewTab !== false) {
                window.open(site.url, '_blank');
              } else {
                window.location.href = site.url;
              }
            });
          }
        } catch (error) {
          console.error('[Quick Link Click] Error:', error);
        }
      });

      // [v1.253] 优先显示站点 favicon；加载失败时用网站名文字填充
      const img = document.createElement('img');
      img.className = 'tm-quick-favicon' + (site.logo ? ' tm-custom-logo' : '');
      img.src = site.favicon;
      img.alt = `${site.name} Favicon`;
      img.loading = 'lazy';
      if (site.logo) img.draggable = false;

      const letterIcon = document.createElement('span');
      letterIcon.className = 'tm-letter-favicon';
      const letterText = getLetterIconText(site.name, site.url);
      letterIcon.textContent = letterText;
      letterIcon.style.background = colorFromString(site.name || site.url);
      // 单字大一点、双字收一点，圆内更匀称
      letterIcon.style.fontSize = letterText.length > 1 ? '17px' : '23px';
      letterIcon.hidden = true;

      img.addEventListener('error', function () {
        img.style.display = 'none';
        letterIcon.hidden = false;
      });
      img.addEventListener('load', function () {
        if (!img.naturalWidth) {
          img.style.display = 'none';
          letterIcon.hidden = false;
        }
      });

      link.appendChild(img);
      link.appendChild(letterIcon);

      const span = document.createElement('span');
      span.textContent = site.name;

      linkItem.appendChild(link);
      linkItem.appendChild(span);

      // [v1.253] 拖拽交换位置
      linkItem.draggable = true;
      linkItem.title = chrome.i18n.getMessage('dragQuickLinkHint');
      linkItem.addEventListener('dragstart', (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', site.url);
        linkItem.classList.add('tm-quick-dragging');
      });
      linkItem.addEventListener('dragend', () => linkItem.classList.remove('tm-quick-dragging'));
      linkItem.addEventListener('dragover', (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        linkItem.classList.add('tm-quick-drop-target');
      });
      linkItem.addEventListener('dragleave', () => linkItem.classList.remove('tm-quick-drop-target'));
      linkItem.addEventListener('drop', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        linkItem.classList.remove('tm-quick-drop-target');
        const sourceUrl = event.dataTransfer.getData('text/plain');
        if (!sourceUrl || sourceUrl === site.url) return;
        const source = quickLinksContainer.querySelector(`.quick-link-item-container[data-url="${CSS.escape(sourceUrl)}"]`);
        if (!source) return;
        const targetIndex = [...quickLinksContainer.children].indexOf(linkItem);
        const sourceIndex = [...quickLinksContainer.children].indexOf(source);
        if (sourceIndex < targetIndex) {
          linkItem.parentNode.insertBefore(source, linkItem.nextSibling);
        } else {
          linkItem.parentNode.insertBefore(source, linkItem);
        }
        const newOrder = [...quickLinksContainer.querySelectorAll('.quick-link-item-container')]
          .map(item => item.dataset.url);
        chrome.storage.sync.set({ quickLinkOrder: newOrder }, () => {
          invalidateQuickLinksCache();
        });
      });

      linkItem.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showContextMenu(e, site);
      });

      fragment.appendChild(linkItem);
    });

    // [v1.253] 不再补空白占位圆：只渲染真实站点，空列表时给一句提示即可
    if (!shortcuts.length) {
      const placeholder = document.createElement('div');
      placeholder.className = 'quick-link-placeholder';
      const hint = document.createElement('span');
      hint.className = 'placeholder-hint';
      hint.textContent = chrome.i18n.getMessage('quickLinksEmptyHint') || '访问网站将自动添加到这里';
      placeholder.appendChild(hint);
      fragment.appendChild(placeholder);
    }

    // [v1.253] 列数按实际数量自适应（最多 10 列），少的时候整体居中，不留空圆
    const columns = Math.max(1, Math.min(shortcuts.length || 1, 10));
    quickLinksContainer.style.gridTemplateColumns = `repeat(${columns}, 76px)`;

    quickLinksContainer.appendChild(fragment);
  }

  // 显示上下文菜单
  function showContextMenu(e, site) {
    console.log('=== Quick Link Context Menu ===');
    console.log('Event:', e.type);
    console.log('Site:', site);
    
    e.preventDefault();
    // 移除任何已存在的上下文菜单
    const existingMenu = document.querySelector('.custom-context-menu');
    if (existingMenu) {
      console.log('Removing existing context menu');
      existingMenu.remove();
    }

    const contextMenu = document.createElement('div');
    contextMenu.className = 'custom-context-menu';

    contextMenu.style.display = 'block';
    contextMenu.style.left = `${e.clientX}px`;
    contextMenu.style.top = `${e.clientY}px`;

    // 定义菜单项
    const menuItems = [
      { text: chrome.i18n.getMessage("openInNewTab"), icon: 'open_in_new', action: () => window.open(site.url, '_blank') },
      { text: chrome.i18n.getMessage("openInNewWindow"), icon: 'launch', action: () => window.open(site.url, '_blank', 'noopener,noreferrer') },
      { text: chrome.i18n.getMessage("openInIncognito"), icon: 'visibility_off', action: () => openInIncognito(site.url) },
      { text: chrome.i18n.getMessage("editQuickLink"), icon: 'edit', action: () => editQuickLink(site) },
      // [v1.253] 固定 / 取消固定，固定后不会被历史推荐覆盖
      { text: chrome.i18n.getMessage("deleteQuickLink"), icon: 'delete', action: () => addToBlacklistConfirm(site) },
      { text: chrome.i18n.getMessage("copyLink"), icon: 'content_copy', action: () => copyToClipboard(site.url) },
      { text: chrome.i18n.getMessage("createQRCode"), icon: 'qr_code', action: () => createQRCode(site.url, site.name) }
    ];

    menuItems.forEach((item, index) => {
      const menuItem = document.createElement('div');
      menuItem.className = 'custom-context-menu-item';
      
      const icon = document.createElement('span');
      icon.className = 'material-icons';
      icon.innerHTML = ICONS[item.icon];
      
      const text = document.createElement('span');
      text.textContent = item.text;

      menuItem.appendChild(icon);
      menuItem.appendChild(text);

      menuItem.addEventListener('click', () => {
        item.action();
        contextMenu.remove();
      });

      if (index === 3 || index === 6) {
        const divider = document.createElement('div');
        divider.className = 'custom-context-menu-divider';
        contextMenu.appendChild(divider);
      }

      contextMenu.appendChild(menuItem);
    });

    document.body.appendChild(contextMenu);

    // 确保菜单不会超出视窗
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const menuRect = contextMenu.getBoundingClientRect();

    if (e.clientX + menuRect.width > viewportWidth) {
      contextMenu.style.left = `${viewportWidth - menuRect.width}px`;
    }

    if (e.clientY + menuRect.height > viewportHeight) {
      contextMenu.style.top = `${viewportHeight - menuRect.height}px`;
    }

    // 点击其他地方闭菜单
    function closeMenu(e) {
      if (!contextMenu.contains(e.target)) {
        contextMenu.remove();
        document.removeEventListener('click', closeMenu);
      }
    }

    // 使用 setTimeout 来确保这个监听器不会立即触发
    setTimeout(() => {
      document.addEventListener('click', closeMenu);
    }, 0);
  }

  // [v1.257] 把站点添加到推荐网站第一位（供书签右键菜单调用）
  async function addQuickLinkToFront(name, url) {
    const href = normalizeQuickUrl(url);
    if (!href || tmIsInternalUrl(href)) return false;

    const list = await getCustomQuickLinks();
    const idx = list.findIndex((item) => normalizeQuickUrl(item.url) === href);
    let entry;
    if (idx >= 0) {
      entry = list.splice(idx, 1)[0];
    } else {
      entry = { name: (name || '').trim() || getSiteName('', href), url };
    }
    if (name && String(name).trim()) entry.name = String(name).trim();
    entry.url = String(url || href).trim() || href;
    list.unshift(entry);
    await setCustomQuickLinks(list);

    // 当前界面顺序里把该站点提到第一个
    const domOrder = [...document.querySelectorAll('#quick-links .quick-link-item-container')]
      .map((el) => el.dataset.url);
    const savedOrder = await getQuickLinkOrder();
    const base = domOrder.length ? domOrder : savedOrder;
    const nextOrder = [entry.url, ...base.filter((u) => normalizeQuickUrl(u) !== href)];
    await new Promise((resolve) => chrome.storage.sync.set({ quickLinkOrder: nextOrder }, resolve));

    invalidateQuickLinksCache();
    await generateQuickLinks();
    showToast(chrome.i18n.getMessage('addedToQuickLinks') || '已添加到推荐网站');
    return true;
  }

  window.tmAddQuickLink = addQuickLinkToFront;

  async function removeCustomQuickLink(url) {
    const href = normalizeQuickUrl(url);
    const list = await getCustomQuickLinks();
    await setCustomQuickLinks(list.filter((item) => normalizeQuickUrl(item.url) !== href));
    const order = await getQuickLinkOrder();
    await new Promise((resolve) => chrome.storage.sync.set({
      quickLinkOrder: (order || []).filter((u) => normalizeQuickUrl(u) !== href)
    }, resolve));
  }

  async function persistQuickLinkEdit(site, newName, newUrl) {
    const newHref = normalizeQuickUrl(newUrl);
    if (!newHref || tmIsInternalUrl(newHref)) return;
    const oldHref = normalizeQuickUrl(site.url);
    const list = await getCustomQuickLinks();
    const idx = list.findIndex((item) => normalizeQuickUrl(item.url) === oldHref);
    if (idx >= 0) {
      list[idx] = { ...list[idx], name: newName, url: newUrl };
    } else {
      list.unshift({ name: newName, url: newUrl, prevUrl: site.url });
    }
    await setCustomQuickLinks(list);

    // 历史推荐项被改名/改址后屏蔽旧站点，避免同站重复出现
    if (idx < 0 && !site.custom) {
      try { await addToBlacklist(new URL(site.url).hostname); } catch (error) { /* ignore */ }
    }

    const order = await getQuickLinkOrder();
    const nextOrder = [newUrl, ...(order || []).filter((u) => {
      const h = normalizeQuickUrl(u);
      return h !== oldHref && h !== newHref;
    })];
    await new Promise((resolve) => chrome.storage.sync.set({ quickLinkOrder: nextOrder }, resolve));

    invalidateQuickLinksCache();
    await generateQuickLinks();
    showToast(chrome.i18n.getMessage('quickLinkUpdated') || '已更新推荐网站');
  }

  // 编辑快捷链接
  function editQuickLink(site) {
    const editDialog = document.getElementById('edit-dialog');
    const editNameInput = document.getElementById('edit-name');
    const editUrlInput = document.getElementById('edit-url');
    const editDialogTitle = editDialog.querySelector('h2');

    editDialogTitle.textContent = chrome.i18n.getMessage("editDialogTitle");

    editNameInput.value = site.name;
    editUrlInput.value = site.url;

    editDialog.style.display = 'block';

    document.getElementById('edit-form').onsubmit = function(event) {
      event.preventDefault();
      const newName = editNameInput.value.trim();
      const newUrl = editUrlInput.value.trim();

      if (newName && newUrl) {
        persistQuickLinkEdit(site, newName, newUrl);
        editDialog.style.display = 'none';
      }
    };

    document.querySelector('.cancel-button').onclick = function() {
      editDialog.style.display = 'none';
    };

    document.querySelector('.close-button').onclick = function() {
      editDialog.style.display = 'none';
    };
  }

  // 刷新单个快捷链接
  function refreshQuickLink(site, oldUrl) {
    const linkItem = document.querySelector(`.quick-link-item-container[data-url="${oldUrl}"]`);
    if (linkItem) {
      const link = linkItem.querySelector('a');
      const img = link.querySelector('img');
      const span = linkItem.querySelector('span');

      link.href = site.url;
      
      // 更新 favicon
      const newFaviconUrl = faviconURL(site.url);
      img.src = newFaviconUrl;
      img.alt = `${site.name} Favicon`;
      
      // 添加错误处理，如果新的 favicon 加载失败，使用默认图标
      img.onerror = function() {
        this.src = '../images/placeholder-icon.svg';
      };

      span.textContent = site.name;

      // 更新 data-url 属性
      linkItem.dataset.url = site.url;
    } else {
      console.error('Quick link element not found for:', oldUrl);
      generateQuickLinks();
    }
  }

  // 确认添加到黑名单
  function addToBlacklistConfirm(site) {
    console.log('=== Quick Link Delete Confirmation ===');
    console.log('Quick link to delete:', site);
    
    const confirmDialog = document.getElementById('confirm-dialog');
    const confirmMessage = document.getElementById('confirm-dialog-message');
    const confirmDeleteQuickLinkMessage = document.getElementById('confirm-delete-quick-link-message');
    
    // 保存要删除的快捷链接
    quickLinkToDelete = site;
    console.log('Set quickLinkToDelete:', quickLinkToDelete);
    
    // 确保两个消息元素都正确显示
    if (confirmMessage) {
      confirmMessage.style.display = 'none'; // 隐藏默认的确认消息
    }
    
    if (confirmDeleteQuickLinkMessage) {
      confirmDeleteQuickLinkMessage.style.display = 'block'; // 显示快捷链接的确认消息
      confirmDeleteQuickLinkMessage.innerHTML = chrome.i18n.getMessage(
        "confirmDeleteQuickLinkMessage", 
        `<strong>${site.name}</strong>`
      );
      console.log('Setting quick link delete message:', confirmDeleteQuickLinkMessage.innerHTML);
    } else {
      console.error('Quick link delete message element not found');
    }
    
    confirmDialog.style.display = 'block';
    
    // 修改确认按钮处理程序
    document.getElementById('confirm-delete-button').onclick = function() {
      console.log('=== Quick Link Delete Confirmed ===');
      console.log('Current quickLinkToDelete:', quickLinkToDelete);
      
      if (quickLinkToDelete) {
        const domain = new URL(quickLinkToDelete.url).hostname;
        console.log('Deleting domain:', domain);

        // [v1.257] 手动添加 / 默认推荐的站点：从自定义列表移除即可（不拉黑域名，免得以后浏览又冒出来）
        if (quickLinkToDelete.custom) {
          removeCustomQuickLink(quickLinkToDelete.url).then(() => {
            invalidateQuickLinksCache();
            generateQuickLinks();
            showToast(chrome.i18n.getMessage('removedFromQuickLinks') || '已从推荐网站移除');
            confirmDialog.style.display = 'none';
            if (confirmMessage) confirmMessage.style.display = 'block';
            if (confirmDeleteQuickLinkMessage) confirmDeleteQuickLinkMessage.style.display = 'none';
            quickLinkToDelete = null;
          });
          return;
        }

        addToBlacklist(domain).then((added) => {
          console.log('Domain added to blacklist:', added);
          if (added) {
            if (quickLinkToDelete.fixed) {
              console.log('Removing fixed shortcut:', quickLinkToDelete);
            }
            generateQuickLinks();
            // 使用 chrome.i18n.getMessage 显示删除成功提示
            showToast(chrome.i18n.getMessage('deleteSuccess'));
          }
          confirmDialog.style.display = 'none';
          // 重置消息显示状态
          if (confirmMessage) confirmMessage.style.display = 'block';
          if (confirmDeleteQuickLinkMessage) confirmDeleteQuickLinkMessage.style.display = 'none';
          console.log('Clearing quickLinkToDelete state');
          quickLinkToDelete = null;
        });
      } else {
        console.error('No quick link selected for deletion');
      }
    };
    
    // 修改取消按钮处理程序
    document.getElementById('cancel-delete-button').onclick = function() {
      console.log('=== Quick Link Delete Cancelled ===');
      console.log('Clearing quickLinkToDelete:', quickLinkToDelete);
      confirmDialog.style.display = 'none';
      // 重置消息显示状态
      if (confirmMessage) confirmMessage.style.display = 'block';
      if (confirmDeleteQuickLinkMessage) confirmDeleteQuickLinkMessage.style.display = 'none';
      quickLinkToDelete = null;
    };
  }

  // 在无痕窗口中打开链接
  function openInIncognito(url) {
    chrome.windows.create({ url: url, incognito: true });
  }

  // 复制链接到剪贴板
  function copyToClipboard(url) {
    try {
      navigator.clipboard.writeText(url).then(() => {
        // 使用本地化消息
        showToast(chrome.i18n.getMessage("linkCopied"));
      }).catch(() => {
        // 使用本地化消息
        showToast(chrome.i18n.getMessage("copyLinkFailed"));
      });
    } catch (err) {
      console.error('Copy failed:', err);
      // 使用本地化消息
      showToast(chrome.i18n.getMessage("copyLinkFailed"));
    }
  }
  // 显示 toast 提示
  function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.style.display = 'block';
    setTimeout(() => {
      toast.style.display = 'none';
    }, 3000); // 显示3秒钟
  }

  // 创建二维码的函数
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
      setTimeout(() => {
        const canvas = qrCodeElement.querySelector('canvas');
        if (canvas) {
          const link = document.createElement('a');
          // 使用书签名称作为文件名，添加 .png 扩展名
          const fileName = `${bookmarkName.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_qrcode.png`;
          link.download = fileName;
          link.href = canvas.toDataURL('image/png');
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      }, 100);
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

  // 获取黑名单
  function getBlacklist() {
    return new Promise((resolve) => {
      chrome.storage.sync.get('blacklist', (result) => {
        resolve(result.blacklist || []);
      });
    });
  }

  // 添加到黑名单
  function addToBlacklist(domain) {
    return new Promise((resolve) => {
      chrome.storage.sync.get('blacklist', (result) => {
        let blacklist = result.blacklist || [];
        if (!blacklist.includes(domain)) {
          blacklist.push(domain);
          chrome.storage.sync.set({ blacklist }, () => {
            resolve(true);
          });
        } else {
          resolve(false);
        }
      });
    });
  }

  // [v1.253] 布局 / 排序 / 固定状态变化时即时重渲染
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace !== 'sync') return;
    if (changes.quickLinksLayout || changes.quickLinkOrder || changes[CUSTOM_QUICK_LINKS_KEY]) {
      invalidateQuickLinksCache();
      generateQuickLinks();
    }
  });

  window.updateQuickLinksLayout = () => {
    invalidateQuickLinksCache();
    return generateQuickLinks();
  };

  // 初始化：全新安装先写入默认推荐网站，再从缓存/历史渲染
  ensureSeededQuickLinks().then(() => {
    quickLinksCache.load();
    generateQuickLinks();
  });

  // 定义主页路径模式
  const MAIN_PAGE_PATTERNS = {
    paths: ['/', '', '/home', '/index', '/main', '/welcome', '/start', '/default', '/dashboard', '/portal', '/explore'],
    // 添加常见的主页查询参数模式
    queryParams: ['home=true', 'page=home', 'view=home'],
    // 添加常见的主页语言变体
    localizedPaths: ['/zh', '/en', '/zh-CN', '/zh-TW', '/en-US']
  };

  // 优化判断主页的逻辑
  function isMainPageUrl(path, query) {
    // 1. 检查基本路径
    if (MAIN_PAGE_PATTERNS.paths.includes(path)) {
      return true;
    }

    // 2. 检查本地化路径变体
    if (MAIN_PAGE_PATTERNS.localizedPaths.some(localePath => path.startsWith(localePath))) {
      return true;
    }

    // 3. 检查查询参数
    if (query && MAIN_PAGE_PATTERNS.queryParams.some(param => query.includes(param))) {
      return true;
    }

    // 4. 检查路径深度（通常主页路径层级较浅）
    const pathSegments = path.split('/').filter(Boolean);
    if (pathSegments.length === 1 && pathSegments[0].toLowerCase().includes('home')) {
      return true;
    }

    return false;
  }

  // 更新域名信息的逻辑
  function updateDomainPageInfo(domainInfo, item) {
    const url = new URL(item.url);
    const path = url.pathname;
    const query = url.search;

    // 判断是否为主页
    if (isMainPageUrl(path, query)) {
      // 如果是主页，且比现有主页更新或尚未设置主页
      if (!domainInfo.mainPage || item.lastVisitTime > domainInfo.mainPage.lastVisitTime) {
        domainInfo.mainPage = item;
      }
    } else {
      // 如果不是主页，更新最近访问的子页面
      if (!domainInfo.lastSubPage || item.lastVisitTime > domainInfo.lastSubPage.lastVisitTime) {
        // 存储访问频率较高的子页面
        if (!domainInfo.subPages) {
          domainInfo.subPages = new Map();
        }
        
        const existingSubPage = domainInfo.subPages.get(path);
        if (existingSubPage) {
          existingSubPage.visitCount++;
          existingSubPage.lastVisitTime = Math.max(existingSubPage.lastVisitTime, item.lastVisitTime);
        } else {
          domainInfo.subPages.set(path, {
            item: item,
            visitCount: 1,
            lastVisitTime: item.lastVisitTime
          });
        }

        domainInfo.lastSubPage = item;
      }
    }

    return domainInfo;
  }

  // 添加返回按钮相关函数
  function showBackButton() {
    let backButton = document.querySelector('.back-to-links');
    if (!backButton) {
      backButton = document.createElement('button');
      backButton.className = 'back-to-links';
      backButton.innerHTML = '<span class="material-icons">arrow_back</span>';
      backButton.title = '返回快捷链接';
      document.querySelector('main').appendChild(backButton);
      
      backButton.addEventListener('click', () => {
        const iframe = document.querySelector('.quick-link-iframe');
        if (iframe) {
          iframe.style.display = 'none';
        }
        document.querySelector('.quick-links-wrapper').style.display = 'flex';
        backButton.style.display = 'none';
      });
    }
    backButton.style.display = 'block';
  }
});