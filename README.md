# CCNA Lab

**CCNA Lab** je nekomerční studijní pomůcka určená pro přípravu na zkoušku **CCNA 1 v7.0 — Introduction to Networks**. Projekt propojuje databázi testových otázek s praktickými laboratorními nástroji, aby studenti mohli učivo procvičovat systémově a bez nutnosti instalace dalších aplikací.

## Co aplikace nabízí

- 158 otázek v angličtině s možností jedné i více správných odpovědí
- Simulaci Cisco finálního testu s 60 náhodnými otázkami a 60minutovým časovačem
- Česká vysvětlení principů jednotlivých otázek
- Automatické rozdělení otázek do tematických kategorií
- Interaktivní párovací otázky a samostatný výběr u otázek s více správnými odpověďmi
- Přepínání mezi otázkami tlačítky, číselným polem nebo šipkami na klávesnici
- Chytré opakování otázek, ve kterých uživatel udělá chybu
- Statistiky úspěšnosti, zvládnutých otázek a progresu podle kategorií
- IPv4 subnetting kalkulačku s výpočtem krok za krokem
- Interaktivní převodník mezi binární, dekadickou a hexadecimální soustavou
- Trenažér zkracování IPv6 adres
- Nekonečný generátor subnettingových a binárních příkladů
- Tmavý moderní vzhled, responzivní rozhraní a klávesové zkratky

Veškerý progres je ukládán pouze lokálně v prohlížeči pomocí `localStorage`.

## Spuštění

Aplikaci lze otevřít přímo souborem [index.html](./index.html). Není nutné instalovat žádné závislosti ani spouštět build.

Databáze otázek je uložená v [questions.js](./questions.js) a obrázky topologií v adresáři [images](./images).

## Nasazení na GitHub Pages

1. Nahraj obsah tohoto repozitáře do větve `main`.
2. Otevři nastavení repozitáře a vyber **Pages**.
3. V části **Build and deployment** zvol **Deploy from a branch**.
4. Jako zdroj nastav větvi `main` a adresář `/ (root)`.
5. Aplikace bude zpřístupněna na adrese GitHub Pages tohoto repozitáře.

## Klávesové zkratky

- `1–9` — výběr odpovědi
- `←` / `→` — předchozí nebo další otázka
- `Enter` — kontrola odpovědi nebo přechod na další otázku

## Účel projektu

Projekt je určen výhradně pro nekomerční vzdělávání a samostatnou přípravu na CCNA 1. Nepředstavuje oficiální studijní materiál společnosti Cisco.
