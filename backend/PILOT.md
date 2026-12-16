# Eix59 — pilot de publicació

Els canvis de codi no activen automàticament els enviaments. Tots els flags absents o diferents de "true" es consideren desactivats.

## 1. Desplegament sense enviaments

Des de backend:
```sh
git pull --ff-only
node --test
npx wrangler d1 migrations apply eix59 --remote
npx wrangler deploy
```

Si wrangler.toml conté MEDIA duplicat, deixa una sola vinculació. Si el bucket eix59-media encara no existeix, comenta la vinculació R2 fins que l'activis. X i Telegram no depenen de R2. No facis públic el bucket.

## 2. Simulació

Autentica't al portal. Desa un esborrany i comprova que hi ha un torn per a la data de prova.
Consulta /api/scheduler/preview?date=AAAA-MM-DD&time=18:30 i a les 19:15, 19:30 i 19:35.
Per simular un esborrany programat sense canviar-lo, afegeix &assume_scheduled=1. La consulta és de només lectura; no envia missatges ni publica.

Per activar el cron només en simulació, afegeix [triggers] crons = ["* * * * *"] al wrangler.toml i EIX59_CRON_ENABLED = "true" sota [vars]. Mantén la resta de flags en "false". Desplega i revisa els logs.

## 3. Activació deliberada (només després de validar)

Configura TELEGRAM_ALERT_CHAT_ID com a secret amb l'ID del grup aprovat. No es reutilitza automàticament el grup de proves. Confirma la vinculació privada de l'editor, el calendari real i la disponibilitat de crèdits a X.

Els flags es poden activar per fases. No copiïs els secrets al repositori.

- EIX59_CRON_ENABLED: executa el coordinador quan hi ha un cron configurat.
- EIX59_LIVE_ENABLED: permet efectes externs.
- TELEGRAM_REMINDERS_ENABLED: permet avisos de Telegram. Per a una prova separada de X, revisa que hi hagi només torns reals i un grup aprovat; l'alarma de les 19:35 es pot activar si no hi ha publicació.
- X_SEND_ENABLED: permet publicacions de X.
- EIX59_SCHEDULING_ENABLED: permet programar esborranys des del portal, quan també estan actius els flags de cron, live i X.

Els recordatoris es planifiquen a les 18:30 i 19:15 si encara no hi ha programació, i a les 19:35 si no consta publicació. El pilot només admet programar a les 19:30. El cron deixa de processar edicions a les 20:00 (hora Europe/Madrid).

Qualsevol intent incert queda registrat i no es reintenta automàticament. Cal reconciliar-lo manualment. Una programació es pot cancel·lar mentre no s'hagi reservat la publicació. Desactivar EIX59_LIVE_ENABLED i desplegar impedeix nous enviaments del cron; no anul·la una petició que ja s'ha enviat.

## 4. Pendent

Proves reals, verificació de R2 i enviament de material audiovisual per Telegram. La integració amb Meta encara no està activa.
