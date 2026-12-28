"""Importação inicial da planilha; usa apenas a biblioteca padrão do Python."""
from pathlib import Path
import json
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parent.parent
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def read_sheet(archive, number, strings):
    cells = {}
    for cell in ET.fromstring(archive.read(f"xl/worksheets/sheet{number}.xml")).findall(".//s:sheetData/s:row/s:c", NS):
        value = cell.find("s:v", NS)
        if value is None:
            continue
        text = value.text
        if cell.get("t") == "s":
            text = strings[int(text)]
        else:
            try:
                text = float(text)
            except (TypeError, ValueError):
                pass
        cells[cell.get("r")] = text
    return cells


def main():
    workbook = next(ROOT.glob("*.xlsx"))
    with zipfile.ZipFile(workbook) as archive:
        strings = ["".join(node.itertext()) for node in ET.fromstring(archive.read("xl/sharedStrings.xml")).findall("s:si", NS)]
        panel, rules, diary = [read_sheet(archive, i, strings) for i in (1, 2, 3)]
    def num(address, default=0):
        value = rules.get(address, default)
        return value if isinstance(value, (int, float)) else default
    ids = ["follow", "watch", "raid", "daily", "ead", "task", "quest"]
    state = {
        "version": 1,
        "panel": {"referenceLevel": panel["C13"], "startMode": "zero", "fixedXp": None,
                  "counts": dict(zip(ids, [panel[f"C{r}"] if r not in (20, 21) else int(panel[f"C{r}"] == "Sim") for r in (16, 17, 20, 21, 22, 23, 24)])),
                  "idleHours": panel["C18"], "dropEnabled": panel["C26"] == "Sim", "dropDay": panel["C19"], "potion": panel["C25"],
                  "autoTasks": "off", "autoQuests": False, "profile": False, "emojiBuys": 0, "emojiDonations": 0, "distinctDonations": 0},
        "absence": {"mode": "end", "perMonth": [2, 2, 2, 2], "penalty": panel["K21"], "manualDays": []},
        "settings": {"curve": "adjustable", "baseMmr": rules["L23"] == "Sim", "secretAutomatic": False, "minutesPerClaim": num("L38"), "hoursPerDay": num("L40"), "taskAccessXp": num("L48"), "tasksPerDay": num("L55")},
        "actions": [{"id": key, "name": rules[f"B{row}"], "xp": num(f"C{row}"), "coins": num(f"D{row}"), "mmr": num(f"E{row}"), "quantity": num(f"F{row}")} for key, row in zip(ids, range(7, 14))],
        "levels": [{"name": rules[f"K{r}"], "old": num(f"L{r}", None), "season": num(f"M{r}", None), "adjustable": num(f"N{r}", None), "baseMmr": num(f"P{r}"), "coinMultiplier": num(f"Q{r}"), "xpMultiplier": num(f"R{r}")} for r in range(7, 16)],
        "idle": {"xp": num("C20"), "coins": num("D20"), "mmr": num("E20"), "hours": num("F20"), "tiers": [{"name": rules[f"B{r}"], "hours": num(f"C{r}"), "rate": num(f"D{r}")} for r in range(23, 26)]},
        "drops": [{"day": r-91, "xp": num(f"C{r}"), "coins": num(f"D{r}"), "mmr": num(f"E{r}"), "normalChest": num(f"P{r}"), "rareChest": num(f"Q{r}")} for r in range(92, 99)],
        "potions": [{"name": rules[f"H{r}"], "xp": num(f"I{r}"), "coins": num(f"J{r}"), "mmr": num(f"K{r}"), "uses": num(f"L{r}")} for r in [92, 93, 94, 95, 96, 97, 98, 99, 100, 102, 103, 104]],
        "taskboard": [{"name": rules[f"B{r}"], "target": num(f"C{r}"), "normalMmr": num(f"D{r}", None), "normalCoins": num(f"E{r}", None), "normalXp": num(f"F{r}", None), "vipMmr": num(f"G{r}", None), "vipCoins": num(f"H{r}", None), "vipXp": num(f"I{r}", None)} for r in range(46, 64)],
        "quests": [{"name": rules[f"B{r}"], "activity": rules[f"C{r}"], "target": num(f"D{r}"), "xp": num(f"F{r}"), "coins": num(f"G{r}")} for r in range(70, 86)],
        "tickets": {"followPrice": num("C136"), "livePrice": num("C137"), "vipDiscount": num("L136")},
        "chests": {"claimsPerAttempt": num("C128"), "chance": num("D128"), "normalToRare": num("P157"), "rareToLegendary": num("P158"), "rarities": [{"name": rules[f"B{r}"], "common": num(f"C{r}"), "rare": num(f"D{r}"), "legendary": num(f"E{r}")} for r in range(157, 160)]},
        "roulette": {"common": [{"name": rules[f"B{r}"], "weight": num(f"C{r}"), "coins": num(f"D{r}")} for r in range(110, 116)], "premium": [{"name": rules[f"H{r}"], "weight": num(f"I{r}"), "coins": num(f"J{r}")} for r in range(110, 115)]},
        "craft": [{"name": rules[f"B{r}"], "rarity": rules[f"C{r}"], **{key: num(f"{col}{r}") for key, col in zip(["coinsCommon", "coinsRare", "coinsLegendary", "xpCommon", "xpRare", "xpLegendary", "mmrCommon", "mmrRare", "mmrLegendary"], "DEFGHIJKL")}} for r in range(168, 180)]
    }
    (ROOT / "data" / "defaults.json").write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    state_path = ROOT / "data" / "state.json"
    if not state_path.exists():
        state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    fixture = {}
    for key, columns in [("panel", ("I", "J", "K")), ("noIdle", ("S", "T", "U")), ("withIdle", ("AC", "AD", "AE"))]:
        fixture[key] = {str(day): {"xp": diary[f"{columns[0]}{day+7}"], "coins": sum(diary[f"{columns[1]}{r}"] for r in range(8, day+8)), "mmr": sum(diary[f"{columns[2]}{r}"] for r in range(8, day+8))} for day in (1, 7, 30, 120)}
    (ROOT / "tests" / "excel-reference.json").write_text(json.dumps(fixture, indent=2), encoding="utf-8")
    print(f"Imported {workbook.name}: {len(state['levels'])} levels, {len(state['taskboard'])} tasks, {len(state['quests'])} quests.")


if __name__ == "__main__":
    main()
