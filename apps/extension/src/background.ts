/// <reference lib="webworker" />

interface ChromeContextMenuInfo {
  menuItemId: string;
  srcUrl?: string;
  linkUrl?: string;
}

declare const chrome: {
  runtime: {
    onInstalled: { addListener(cb: () => void): void };
    getURL(path: string): string;
  };
  contextMenus: {
    removeAll(cb?: () => void): void;
    create(opts: { id: string; title: string; contexts: string[] }): void;
    onClicked: { addListener(cb: (info: ChromeContextMenuInfo) => void): void };
  };
  windows: {
    create(opts: { url: string; type: string; width: number; height: number }): void;
  };
};

const MENU_ID = 'wasslcheck-inspect-receipt';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'فحص الوصل عبر WasslCheck (تحليل جنائي محلي)',
      contexts: ['image', 'link'],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== MENU_ID) return;
  const targetUrl = info.srcUrl ?? info.linkUrl;
  const popupUrl = targetUrl
    ? chrome.runtime.getURL(`popup.html?src=${encodeURIComponent(targetUrl)}`)
    : chrome.runtime.getURL('popup.html');

  chrome.windows.create({
    url: popupUrl,
    type: 'popup',
    width: 460,
    height: 680,
  });
});
