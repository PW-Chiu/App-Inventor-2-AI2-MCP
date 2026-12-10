// Builds src/data/icons.json from an unpacked lucide-static package.
// Usage: node scripts/generate-icons.mjs <path to package>
import fs from 'node:fs';
import path from 'node:path';

const NAMES = `activity alarm-clock arrow-left arrow-right award baby badge-check banknote battery bed bell bike book book-open bookmark box briefcase brush building bus cake calculator calendar camera car cat chart-bar chart-line chart-pie check chevron-down chevron-left chevron-right chevron-up circle-alert circle-check circle-help circle-plus circle-user clipboard-list clock cloud cloud-rain coffee coins compass cookie credit-card crown database dices dog download droplet dumbbell earth eye eye-off file-text film flag flame flower folder footprints gamepad-2 gauge gem gift globe graduation-cap hand-heart handshake headphones heart heart-handshake heart-pulse history house image inbox info key languages layers leaf library lightbulb link list list-checks list-todo lock log-in log-out mail map map-pin medal menu message-circle messages-square mic minus moon mountain music navigation newspaper notebook-pen package palette party-popper paw-print pause pencil phone piggy-bank pill plane play plus puzzle qr-code receipt refresh-cw rocket save scan school search send settings share-2 shield shirt shopping-bag shopping-cart smartphone smile snowflake sofa sparkles square-pen star stethoscope store sun tag target thermometer thumbs-down thumbs-up ticket timer train-front trash-2 trees trophy truck umbrella upload user user-plus users utensils video volume-2 wallet watch waves wifi wrench x zap`.split(' ');

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/generate-icons.mjs <lucide-static package>');
const icons = {};
for (const name of NAMES) {
  const file = path.join(dir, 'icons', `${name}.svg`);
  if (!fs.existsSync(file)) { console.warn('missing', name); continue; }
  icons[name] = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(fs.readFileSync(file, 'utf8'))[1].replace(/\s*\n\s*/g, '').replace(/ \/>/g, '/>');
}
fs.writeFileSync(new URL('../src/data/icons.json', import.meta.url), `${JSON.stringify(icons, null, 1)}\n`);
console.log(Object.keys(icons).length, 'icons');
