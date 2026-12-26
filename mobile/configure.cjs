const fs = require('node:fs');
const url = new URL(process.argv[2]);
if (url.protocol !== 'https:' || url.username || url.password || url.href !== url.origin + '/') {
  throw Error('Supply only the trusted HTTPS origin of your deployed KALYA web application.');
}
const file = __dirname + '/capacitor.config.json';
const config = JSON.parse(fs.readFileSync(file,'utf8'));
config.server = {url:url.origin,cleartext:false};
fs.writeFileSync(file,JSON.stringify(config,null,2)+'\n');
