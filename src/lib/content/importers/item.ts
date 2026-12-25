import type { ArmorDef, ItemDef, WeaponDef } from '../../engine/types';
import type { EntityLike } from './class';

const ARMOR_TYPES: Record<string, ArmorDef['armorType']> = {
  LA: 'light',
  MA: 'medium',
  HA: 'heavy',
  S: 'shield'
};

export function importBaseItem(entity: EntityLike): ItemDef | undefined {
  const j = entity.json;
  const rawType = typeof j.type === 'string' ? j.type.split('|')[0].toUpperCase() : '';

  if (rawType in ARMOR_TYPES && typeof j.ac === 'number') {
    const armorType = ARMOR_TYPES[rawType];
    const minStrRaw = typeof j.strength === 'string' ? Number.parseInt(j.strength, 10) : j.strength;
    const armor: ArmorDef = {
      kind: 'armor',
      ref: entity.id,
      name: j.name ?? entity.name,
      armorType,
      baseAc: j.ac,
      ...(armorType === 'medium' ? { maxDex: 2 } : {}),
      ...(j.stealth ? { stealthDisadvantage: true } : {}),
      ...(Number.isInteger(minStrRaw) && minStrRaw > 0 ? { minStr: minStrRaw } : {})
    };
    return armor;
  }

  if ((rawType === 'M' || rawType === 'R') && typeof j.dmg1 === 'string') {
    const props = Array.isArray(j.property)
      ? j.property
          .filter((p: unknown): p is string => typeof p === 'string')
          .map((p: string) => p.split('|')[0].toLowerCase())
      : [];
    const weapon: WeaponDef = {
      kind: 'weapon',
      ref: entity.id,
      name: j.name ?? entity.name,
      damage: j.dmg1,
      ...(typeof j.dmgType === 'string' ? { damageType: j.dmgType } : {}),
      ...(typeof j.dmg2 === 'string' ? { versatile: j.dmg2 } : {}),
      category: j.weaponCategory === 'martial' ? 'martial' : 'simple',
      ranged: rawType === 'R',
      properties: props,
      ...(Array.isArray(j.mastery) ? { mastery: j.mastery.filter((m: unknown): m is string => typeof m === 'string') } : {})
    };
    return weapon;
  }

  return undefined;
}
