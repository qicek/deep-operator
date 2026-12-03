import { describe, expect, it } from 'vitest';
import { addToBackpack, autoEquip, bonuses, discard, moveItem, platePoints, setPlatePoints, starterGear, unequip } from '../src/logic/gear';
import { describe as describeItem, itemValue, makeUpgrade, makeWeapon, rollItem, weaponStats } from '../src/logic/items';
import { makeRng } from '../src/logic/rng';

describe('ekwipunek', () => {
  it('start: jedna broń podstawowa P1, puste ulepszenia, plecak 21', () => {
    const g = starterGear();
    expect(g.weapons.filter(Boolean)).toHaveLength(1);
    expect(g.weapons[0]!.type).toBe('basic');
    expect(g.upgrades.every((u) => u === null)).toBe(true);
    expect(g.backpack).toHaveLength(21);
  });

  it('plecak pełny → null', () => {
    let g = starterGear();
    for (let i = 0; i < 21; i++) g = addToBackpack(g, makeUpgrade('medkit'))!;
    expect(addToBackpack(g, makeUpgrade('medkit'))).toBeNull();
  });

  it('broń tylko w gnieździe broni, ulepszenie tylko w gnieździe ulepszeń', () => {
    let g = addToBackpack(starterGear(), makeUpgrade('medkit'))!;
    expect(moveItem(g, { area: 'backpack', index: 0 }, { area: 'weapons', index: 1 }).error).toBeTruthy();
    g = moveItem(g, { area: 'backpack', index: 0 }, { area: 'upgrades', index: 2 }).gear;
    expect(g.upgrades[2]!.type).toBe('medkit');
  });

  it('med-kity się sumują, radar tylko jeden', () => {
    let g = starterGear();
    g = addToBackpack(g, makeUpgrade('medkit', 1))!;
    g = addToBackpack(g, makeUpgrade('medkit', 2))!;
    g = addToBackpack(g, makeUpgrade('radar'))!;
    g = addToBackpack(g, makeUpgrade('radar', 2))!;
    g = autoEquip(g, { area: 'backpack', index: 0 }).gear;
    g = autoEquip(g, { area: 'backpack', index: 1 }).gear;
    g = autoEquip(g, { area: 'backpack', index: 2 }).gear;
    expect(bonuses(g).medkit).toBeCloseTo(0.25);
    expect(moveItem(g, { area: 'backpack', index: 3 }, { area: 'upgrades', index: 3 }).error).toMatch(/tylko jedno/);
    // autoEquip podmienia istniejący radar zamiast dokładać drugi
    g = autoEquip(g, { area: 'backpack', index: 3 }).gear;
    expect(g.upgrades.filter((u) => u?.type === 'radar')).toHaveLength(1);
    expect(bonuses(g).radar).toBe(2);
  });

  it('nie można zdjąć ani wyrzucić ostatniej broni', () => {
    const g = starterGear();
    expect(unequip(g, { area: 'weapons', index: 0 }).error).toBeTruthy();
    expect(discard(g, { area: 'weapons', index: 0 }).error).toBeTruthy();
  });

  it('płyty osłonowe: punkty wg poziomu i wytrzymałości, zapis zużycia', () => {
    let g = addToBackpack(starterGear(), makeUpgrade('plate', 2, 'common', 0.5))!;
    g = autoEquip(g, { area: 'backpack', index: 0 }).gear;
    expect(platePoints(g)).toEqual([[0, 40]]);
    g = setPlatePoints(g, [[0, 20]]);
    expect(g.upgrades[0]!.durability).toBeCloseTo(0.25);
  });
});

describe('przedmioty', () => {
  it('statystyki broni wg P i mnożnika poziomu', () => {
    expect(weaponStats(makeWeapon('basic', 1)).damage).toBe(5);
    expect(weaponStats(makeWeapon('basic', 2)).damage).toBe(6.8);
    expect(weaponStats(makeWeapon('basic', 3)).rate).toBe(4.8);
    expect(weaponStats(makeWeapon('pierce', 3)).pierces).toBe(3);
    expect(weaponStats(makeWeapon('nova', 2)).range).toBe(3);
    expect(weaponStats(makeWeapon('basic', 1), 1.03).damage).toBe(5.2);
  });

  it('jakość 0–100: obrażenia ±15%, cena wg jakości', () => {
    expect(weaponStats(makeWeapon('basic', 1, 'common', [], 0)).damage).toBe(4.3);
    expect(weaponStats(makeWeapon('basic', 1, 'common', [], 100)).damage).toBe(5.8);
    expect(itemValue(makeWeapon('basic', 1, 'common', [], 0))).toBe(320);
    expect(itemValue(makeWeapon('basic', 1, 'common', [], 100))).toBe(580);
  });

  it('wartość: rzadkość, umiejętności i uszkodzenie płyty', () => {
    expect(itemValue(makeWeapon('basic', 1))).toBe(450);
    expect(itemValue(makeWeapon('basic', 1, 'unique'))).toBe(1130);
    expect(itemValue(makeWeapon('basic', 1, 'rare', ['freeze']))).toBe(740);
    expect(itemValue(makeUpgrade('plate', 1, 'common', 0.8))).toBe(360);
  });

  it('losowanie: pierwsza mapa prawie samo P1, rzadkie z umiejętnościami', () => {
    const rng = makeRng('loot');
    let p1 = 0;
    for (let i = 0; i < 1000; i++) {
      const it = rollItem(rng, { subchapter: 1, depthFrac: 0.5, rarityBonus: 0 });
      if (it.tier === 1) p1++;
      if (it.cat === 'weapon') {
        const max = { common: 0, rare: 1, unique: 2 }[it.rarity];
        expect(it.specials.length).toBeLessThanOrEqual(max);
        if (it.rarity !== 'common') expect(it.specials.length).toBeGreaterThan(0);
      }
    }
    expect(p1).toBeGreaterThan(900);
  });

  it('opis zawiera umiejętności i wartość', () => {
    const lines = describeItem(makeWeapon('spread', 1, 'rare', ['knockback']));
    expect(lines.some(([k, v]) => k === '★' && v === 'odrzut')).toBe(true);
    expect(lines.some(([k]) => k === 'Wartość')).toBe(true);
  });
});
