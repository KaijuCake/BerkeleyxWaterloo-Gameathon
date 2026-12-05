import { chestWeapons } from './weapons.js';

const slots = [
  ['weapon', 'Weapon'], ['helmet', 'Helmet'], ['torso', 'Torso'], ['leggings', 'Leggings'],
  ['boots', 'Boots'], ['accessory1', 'Accessory 1'], ['accessory2', 'Accessory 2'], ['accessory3', 'Accessory 3'],
];
const items = {
  blade: { name: 'Rift blade', slot: 'weapon' },
  hood: { name: 'Scout hood', slot: 'helmet' },
  boots: { name: 'Trail boots', slot: 'boots' },
  charm: { name: 'Bell charm', slot: 'accessory' },
  ...Object.fromEntries(chestWeapons.map((weapon) => [weapon.id, weapon])),
};

export function createInventory(equipment, backpack, onChange) {
  const worn = new Map();
  const bag = new Set();
  function tile(container, label, item, action, description) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.disabled = !item;
    const caption = document.createElement('span');
    caption.textContent = item?.name ?? 'Empty';
    button.append(caption);
    if (item) {
      button.setAttribute('aria-label', description);
      if (item.quip) button.title = item.quip;
      button.addEventListener('click', action);
    }
    container.append(button);
  }

  function equip(id) {
    const item = items[id];
    const key = item.slot === 'accessory'
      ? slots.map(([name]) => name).find((name) => name.startsWith('accessory') && !worn.has(name)) ?? 'accessory1'
      : item.slot;
    if (worn.has(key)) bag.add(worn.get(key));
    bag.delete(id);
    worn.set(key, id);
    refresh();
  }

  function refresh() {
    const focused = document.activeElement;
    equipment.replaceChildren();
    backpack.replaceChildren();
    for (const [key, label] of slots) {
      const id = worn.get(key);
      const item = items[id];
      tile(equipment, label, item, () => {
        worn.delete(key);
        bag.add(id);
        refresh();
      }, `Unequip ${item?.name}`);
    }
    const packed = [...bag];
    for (let i = 0; i < 4; i++) {
      const id = packed[i];
      const item = items[id];
      tile(backpack, 'Backpack', item, () => equip(id), `Equip ${item?.name}`);
    }
    if (!focused?.isConnected) {
      (backpack.querySelector('button:enabled') ?? equipment.querySelector('button:enabled'))?.focus();
    }
    onChange();
  }

  return {
    hasWeapon: () => worn.has('weapon'),
    ownsWeapon: () => worn.has('weapon') || [...bag].some(id => items[id]?.slot === 'weapon'),
    weapon: () => worn.get('weapon'),
    defense: () => Number(worn.has('helmet')) + Number(worn.has('boots')),
    snapshot: () => ({ worn: [...worn], bag: [...bag] }),
    reset(saved) {
      worn.clear();
      bag.clear();
      if (Array.isArray(saved?.worn)) {
        for (const entry of saved.worn) {
          if (!Array.isArray(entry)) continue;
          const [slot, id] = entry;
          const accepted = slots.some(([key]) => key === slot);
          if (accepted && Object.hasOwn(items, id) &&
              (items[id].slot === slot || items[id].slot === 'accessory' && slot.startsWith('accessory'))) worn.set(slot, id);
        }
      }
      if (Array.isArray(saved?.bag)) {
        for (const id of saved.bag) if (Object.hasOwn(items, id) && ![...worn.values()].includes(id)) bag.add(id);
      }
      refresh();
    },
    collect(id, autoEquip = false) {
      if (bag.has(id) || [...worn.values()].includes(id)) return;
      if (autoEquip) equip(id);
      else {
        bag.add(id);
        refresh();
      }
    },
  };
}
