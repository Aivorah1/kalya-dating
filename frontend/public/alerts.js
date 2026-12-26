self.addEventListener('push',event=>{
  event.waitUntil(self.registration.showNotification('KALYA',{body:'Open the app for an update.',tag:'kalya-update'}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/notifications'));
});
