export function initializeAdminNavigation(): void {
  const content = document.querySelector<HTMLElement>('#admin-content')!
  const tabs = document.createElement('nav'); tabs.className = 'admin-navigation'; tabs.setAttribute('aria-label','管理メニュー')
  const groups = [
    { id: 'town', label: '街・イベント', selectors: ['#town-editor'] },
    { id: 'accounts', label: 'アカウント', selectors: ['.user-panel', '#account-dashboard'] },
    { id: 'settings', label: 'ゲーム設定', selectors: ['.player-character-panel'] },
    { id: 'history', label: '操作履歴', selectors: ['.history-panel'] },
  ]
  const panels: HTMLElement[] = [], buttons: HTMLButtonElement[] = []
  const select = (index: number): void => { panels.forEach((panel,i)=>panel.hidden=i!==index);buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index))) }
  groups.forEach((group,index)=>{
    const panel=document.createElement('div');panel.className='admin-view';panel.id='admin-view-'+group.id
    group.selectors.forEach(selector=>{const node=content.querySelector(selector);if(node)panel.append(node)})
    content.append(panel);panels.push(panel)
    const button=document.createElement('button');button.type='button';button.textContent=group.label;button.addEventListener('click',()=>select(index));tabs.append(button);buttons.push(button)
  })
  content.prepend(tabs)
  const note=content.querySelector('.security-note');if(note)content.append(note)
  select(0)
}
