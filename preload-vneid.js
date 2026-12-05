const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('vn',{
  status:()=>ipcRenderer.invoke('vneid:status'),
  save:(u,p)=>ipcRenderer.invoke('vneid:save',{u,p}),
  del:()=>ipcRenderer.invoke('vneid:del'),
  close:()=>window.close()
});
