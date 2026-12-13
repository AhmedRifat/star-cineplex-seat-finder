const dashboard = chrome.runtime.getURL('dashboard.html');

async function openDashboard() {
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [dashboard] });
  if (!open) {
    await chrome.tabs.create({ url: dashboard });
    return;
  }
  await chrome.windows.update(open.windowId, { focused: true });
  await chrome.tabs.update(open.tabId, { active: true });
}

chrome.action.onClicked.addListener(openDashboard);
chrome.notifications.onClicked.addListener((id) => {
  if (id === 'seat-match') {
    void chrome.notifications.clear(id);
    void openDashboard();
  }
});
