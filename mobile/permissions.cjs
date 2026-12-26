const fs=require('node:fs');
const path=require('node:path');
function insert(name,after,contents,marker){
  const file=path.join(__dirname,name);
  if(!fs.existsSync(file))return;
  const src=fs.readFileSync(file,'utf8');
  if(src.includes(marker))return;
  if(!src.includes(after))throw Error('Platform template changed');
  fs.writeFileSync(file,src.replace(after,after+'\n'+contents));
}
insert('android/app/src/main/AndroidManifest.xml','<uses-permission android:name="android.permission.INTERNET" />',
  '<uses-permission android:name="android.permission.CAMERA" />\n    <uses-permission android:name="android.permission.RECORD_AUDIO" />','android.permission.RECORD_AUDIO');
insert('ios/App/App/Info.plist','<dict>',
  '<key>NSCameraUsageDescription</key><string>Use your camera for a video call you choose to join.</string>\n<key>NSMicrophoneUsageDescription</key><string>Use your microphone for calls and voice notes you choose to record.</string>','NSCameraUsageDescription');
