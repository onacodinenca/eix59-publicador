# Eix 59 — persistència compartida (preparació, NO desplegada)

La maqueta publicada a GitHub Pages continua utilitzant store.js i localStorage. No hi ha credencials, ni dades reals, ni automatització activa en aquest repositori públic.

## Backend preparat

- D1: migració amb editors, torns, esborranys versionats, arxiu de publicacions, log i deduplicació de recordatoris.
- Worker: endpoints autenticats de lectura d'arxiu i escriptura d'esborranys; validació JWT de Cloudflare Access i conflictes de revisió.
- No hi ha cap endpoint de publicació ni cron: el sistema rebutja explícitament programar publicacions reals fins que estigui implementat el motor i validat X.
- La interfície actual no està connectada a aquesta API. Cal adaptar-la i servir-la des del mateix origen privat, amb Access. No exposar titulars ni identificadors personals a GitHub Pages.

## Activació (requereix compte Cloudflare i domini administrat)

1. Crea una base D1 anomenada eix59.
2. Des de backend/, executa npm install i copia wrangler.example.toml a wrangler.toml.
3. Completa database_id i configura una aplicació Cloudflare Access que permeti només correus autoritzats. Indica l'issuer i AUD correctes. Configura una ruta/domini privat per al Worker; no activis workers.dev públic.
4. Aplica la migració amb npx wrangler d1 migrations apply eix59 --remote, i desplega amb npm run deploy.
5. Verifica respostes 401 sense token, lectura amb Access, escriptura i conflictes de revisió amb proves d'integració.
6. Connecta la UI al mateix origen, valida el format de X, implementa el motor, la deduplicació i la gestió d'errors incerts, i prova EnaCast/Telegram/X abans de posar en producció.

Cal mantenir els identificadors de Telegram i tokens al servidor. Les publicacions reals han de registrar l'ID retornat per X; un timeout no equival a error definitiu i no s'ha de republicar a cegues.

## Còpies

Exporta la base D1 periòdicament i guarda les còpies en un espai restringit. La maqueta té CSV i JSON locals. L'arxiu editorial i el log tècnic real han de tenir polítiques de retenció i permisos diferenciats.

Aquesta preparació encara no s'ha desplegat ni provat contra una base D1 real.

## Fils de X

La migració 0002 desa el format de publicació i les separacions manuals, i crea una taula per a cada tuit d'un fil. El portal de demo permet reprendre un fil parcial sense repetir els tuits simulats que ja consten com a enviats. El backend real encara no executa aquesta lògica: cal implementar el motor amb exclusió mútua, identificadors de resposta de X, validació oficial de longitud i conciliació de respostes incertes abans de reintentar. No es pot assumir que un timeout equivalgui a un tuit no publicat.
