const express = require("express");

const { createHmac, timingSafeEqual, randomBytes, randomInt } = require("crypto");

const { Pool } = require("pg");

const app = express();

const pool = new Pool({

  connectionString: process.env.DATABASE_URL,

  ssl: { rejectUnauthorized: false }

});

app.post("/webhooks/221", express.raw({ type: "application/json" }), async (req, res) => {

  const raw = req.body.toString("utf8");

  const timestamp = req.get("X-221-Timestamp");

  const signature = req.get("X-221-Signature");

  const secret = process.env.WEBHOOK_SECRET;

 

  if (!timestamp || !signature || !secret) {

    return res.sendStatus(400);

  }

 

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));

 

  if (!Number.isFinite(age) || age > 300) {

    return res.sendStatus(400);

  }

 

  const expected = "v1=" + createHmac("sha256", secret)

    .update(`${timestamp}.${raw}`)

    .digest("hex");

 

  const a = Buffer.from(expected);

  const b = Buffer.from(signature);

 

  if (a.length !== b.length || !timingSafeEqual(a, b)) {

    return res.sendStatus(400);

  }

 

  try {

    const event = JSON.parse(raw);

 

    if (!event.id || !event.type) {

      return res.sendStatus(400);

    }

 if (!["payment.succeeded", "payment.failed", "payment.expired"].includes(event.type)) {

      return res.sendStatus(200);

    }

 

    if (!event.object_id) {

      return res.sendStatus(400);

    }

const dejaTraite = await pool.query(

  `SELECT id FROM webhook_events WHERE id = $1`,

  [event.id]

);

 

if (dejaTraite.rowCount > 0) {

  console.log("Événement déjà traité :", event.id);

  return res.sendStatus(200);

}

    const apiKey = (process.env.ORVLABS_API_KEY || "").trim();

    if (!apiKey.startsWith("sk_221_pay_test_")) {

      return res.status(503).json({

        erreur: "Seules les clés de test 221 Pay sont autorisées."

      });

    }

    const apiUrl = process.env.ORVLABS_API_URL;

 

    const verification = await fetch(

      `${apiUrl}/v1/payments/${event.object_id}`,

      {

        headers: {

          "Authorization": `Bearer ${apiKey}`

        }

      }

    );

 

    if (!verification.ok) {

      console.error("Vérification 221 Pay impossible :", verification.status);

      return res.sendStatus(500);

    }

 

  const paiement = await verification.json();

 

const resultat = await pool.query(

  `UPDATE paiements

   SET statut = $1::varchar(30),

       date_confirmation = CASE

         WHEN $1::varchar(30) = 'confirmed' THEN NOW()

         ELSE date_confirmation

       END,

       activation_status = CASE

         WHEN $1::varchar(30) = 'confirmed' THEN 'waiting'

         ELSE activation_status

       END

   WHERE paiement_id = $2`,

  [paiement.status, event.object_id]

);

    if (resultat.rowCount === 0) {

      console.error("Paiement introuvable dans Neon");

      return res.sendStatus(500);

    }

 

    await pool.query(

      `INSERT INTO webhook_events (id, type)

       VALUES ($1, $2)

       ON CONFLICT (id) DO NOTHING`,

      [event.id, event.type]

    );

 

    console.log("Statut du paiement enregistré :", paiement.status);

 

    return res.sendStatus(200);

 

  } catch (error) {

    console.error("Erreur webhook 221 Pay :", error);

    return res.sendStatus(500);

  }

});

app.use(express.json({ limit: "20kb" }));

app.get("/health/db", async (req, res) => {

  try {

    const result = await pool.query("SELECT NOW() AS heure");

    return res.json({

      database: "connected",

      heure: result.rows[0].heure

    });

  } catch (error) {

   console.error("Erreur connexion Neon :", error);

    return res.status(503).json({

      database: "disconnected"

    });

  }

});

const forfaits = [

  {

    id: "jour",

    nom: "Pass 1 jour",

    prix: 200,

    duree: "24 heures"

  },

  {

    id: "semaine",

    nom: "Pass 1 semaine",

    prix: 700,

    duree: "7 jours"

  },

  {

    id: "quinzaine",

    nom: "Pass 2 semaines",

    prix: 1200,

    duree: "14 jours"

  },

  {

    id: "mois",

    nom: "Pass 1 mois",

    prix: 2000,

    duree: "30 jours"

  }

];

// Page d'accueil

app.get("/", (req, res) => {

  res.send("AFRIKI SERVICE : serveur opérationnel !");

});

 

// Conditions générales

app.get("/conditions", (req, res) => {

  res.send(`

<!DOCTYPE html>

<html lang="fr">

<head>

  <meta charset="UTF-8">

  <meta name="viewport" content="width=device-width, initial-scale=1">

  <title>Conditions générales - AFRIKI SERVICE</title>

  <meta name="description" content="Conditions générales d'utilisation du Wi-Fi AFRIKI SERVICE au Sénégal.">

 

  <style>

    body {

      font-family: Arial, sans-serif;

      max-width: 850px;

      margin: 30px auto;

      padding: 20px;

      line-height: 1.7;

      color: #222;

      background: #f5f7fa;

    }

 

    main {

      background: white;

      padding: 25px;

      border-radius: 12px;

    }

 

    h1, h2 {

      color: #075b45;

    }

 

    h2 {

      margin-top: 28px;

    }

  </style>

</head>

 

<body>

  <main>

    <h1>AFRIKI SERVICE</h1>

    <h2>Conditions générales d'utilisation du Wi-Fi</h2>

 

    <p><strong>Éditeur du service :</strong> AFRIKI SERVICE</p>

    <p><strong>Localisation :</strong> Bargny, Sénégal</p>

    <p><strong>Contact :</strong> +221 70 674 29 74</p>

 

    <h2>1. Objet du service</h2>

    <p>AFRIKI SERVICE propose un accès Internet sans fil (Wi-Fi) payant aux utilisateurs disposant d'un forfait valide.</p>

 

    <h2>2. Forfaits et tarifs</h2>

    <ul>

      <li>Pass 1 jour (24 heures) : 200 FCFA</li>

      <li>Pass 1 semaine (7 jours) : 700 FCFA</li>

      <li>Pass 2 semaines (14 jours) : 1 200 FCFA</li>

      <li>Pass 1 mois (30 jours) : 2 000 FCFA</li>

    </ul>

 

    <h2>3. Paiement</h2>

    <p>Le paiement s'effectue par les moyens proposés sur le portail officiel. L'accès est accordé après confirmation du paiement.</p>

 

    <h2>4. Utilisation du réseau</h2>

    <p>L'utilisateur s'engage à respecter les lois du Sénégal et à ne pas utiliser le réseau pour des activités frauduleuses ou illégales.</p>

 

    <h2>5. Identifiants et sécurité</h2>

    <p>L'utilisateur doit préserver la confidentialité de ses identifiants et reste responsable de leur utilisation.</p>

 

    <h2>6. Disponibilité du service</h2>

    <p>Le service peut connaître des interruptions temporaires pour des raisons techniques ou de maintenance.</p>

 

    <h2>7. Remboursement et réclamations</h2>

    <p>Toute réclamation concernant un paiement ou un accès non fonctionnel peut être adressée à AFRIKI SERVICE au numéro indiqué ci-dessus.</p>

 

    <h2>8. Données personnelles</h2>

    <p>Les informations nécessaires à la gestion des connexions et des paiements sont utilisées pour fournir et sécuriser le service.</p>

 

    <h2>9. Contact</h2>

    <p>Pour toute question ou réclamation, contactez AFRIKI SERVICE :</p>

    <p><strong>Téléphone : +221 70 674 29 74</strong></p>

    <p><strong>Localisation : Bargny, Sénégal</strong></p>

 

    <p>Dernière mise à jour : 26 novembre 2026.</p>

  </main>

</body>

</html>

  `);

});

app.get("/api/mikrotik/ping", (req, res) => {

  const secret = (process.env.MIKROTIK_POLL_TOKEN || "").trim();

  const authorization = req.get("Authorization") || "";

  const token = authorization.replace(/^Bearer\s+/i, "");

 

  if (!secret) {

    return res.sendStatus(503);

  }

 

  const a = Buffer.from(secret);

  const b = Buffer.from(token);

 

  if (a.length !== b.length || !timingSafeEqual(a, b)) {

    return res.sendStatus(401);

  }

 

  return res.json({

    service: "AFRIKI SERVICE",

    mikrotik: "authorized",

    mode: "test"

  });

});

app.get("/api/mikrotik/tickets", async (req, res) => {

  const secret = (process.env.MIKROTIK_POLL_TOKEN || "").trim();

  const authorization = req.get("Authorization") || "";

  const token = authorization.replace(/^Bearer\s+/i, "");

 

  const a = Buffer.from(secret);

  const b = Buffer.from(token);

console.log("TICKETS - Secret présent :", Boolean(secret));

console.log("TICKETS - Longueur secret :", a.length);

console.log("TICKETS - Longueur reçu :", b.length);

  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {

    return res.sendStatus(401);

  }

 

  const plans = {

    jour: { profile: "AFRIKI_JOUR", duration: 86400 },

    semaine: { profile: "AFRIKI_SEMAINE", duration: 604800 },

    quinzaine: { profile: "AFRIKI_14J", duration: 1209600 },

    mois: { profile: "AFRIKI_30J", duration: 2592000 }

  };

 

  try {

  const username = Array.from({ length: 4 }, () =>

  String.fromCharCode(65 + randomInt(0, 26))

).join("");

 

const password = String(randomInt(0, 10000)).padStart(4, "0");

 

    const result = await pool.query(

      `WITH prochain AS (

        SELECT id

        FROM paiements

        WHERE statut = 'confirmed'

        AND forfait IN ('jour', 'semaine', 'quinzaine', 'mois')

        AND activation_status = 'waiting'

        ORDER BY date_confirmation ASC

        FOR UPDATE SKIP LOCKED

        LIMIT 1

      )

      UPDATE paiements p

      SET activation_status = 'processing',

          activation_claimed_at = NOW(),

          hotspot_username = COALESCE(p.hotspot_username, $1),

          hotspot_password = COALESCE(p.hotspot_password, $2)

      FROM prochain

      WHERE p.id = prochain.id

      RETURNING p.id, p.forfait,

                p.hotspot_username, p.hotspot_password`,

      [username, password]

    );

 

    if (result.rows.length === 0) {

      return res.type("text/plain").send("NONE");

    }

 

    const ticket = result.rows[0];

    const plan = plans[ticket.forfait];

 

    return res.type("text/plain").send([

      ticket.id,

      ticket.hotspot_username,

      ticket.hotspot_password,

      plan.profile,

      plan.duration

    ].join("|"));

 

  } catch (error) {

    console.error("Erreur récupération ticket :", error);

    return res.sendStatus(500);

  }

});

app.post("/api/mikrotik/activate", async (req, res) => {

  const secret = (process.env.MIKROTIK_POLL_TOKEN || "").trim();

  const authorization = req.get("Authorization") || "";

  const token = authorization.replace(/^Bearer\s+/i, "");

 

  const a = Buffer.from(secret);

  const b = Buffer.from(token);

 

  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {

    return res.sendStatus(401);

  }

 

  const { id, username } = req.body || {};

 

  if (!id || !username) {

    console.warn("ACTIVATE - requête incomplète");

    return res.sendStatus(400);

  }

 

  console.log("ACTIVATE - demande reçue", { id: String(id), username });

 

  try {

    const result = await pool.query(

      `UPDATE paiements

       SET expiration_at = COALESCE(

         expiration_at,

         NOW() + CASE forfait

           WHEN 'jour' THEN INTERVAL '1 day'

           WHEN 'semaine' THEN INTERVAL '7 days'

           WHEN 'quinzaine' THEN INTERVAL '14 days'

           WHEN 'mois' THEN INTERVAL '30 days'

         END

       )

       WHERE id = $1

       AND hotspot_username = $2

       AND activation_status = 'processing'

       AND statut = 'confirmed'

       RETURNING expiration_at, forfait, statut, activation_status`,

      [id, username]

    );

 

    if (result.rowCount === 0) {

      const diagnostic = await pool.query(

        `SELECT id, statut, activation_status, forfait, hotspot_username,

                expiration_at IS NOT NULL AS expiration_deja_definie

         FROM paiements WHERE id = $1`,

        [id]

      );

      console.warn("ACTIVATE - aucune ligne mise à jour", diagnostic.rows[0] || "ID introuvable");

      return res.status(409).type("text/plain").send("ACTIVATION_CONFLICT");

    }

 

    console.log("ACTIVATE - expiration enregistrée", {

      id: String(id),

      username,

      forfait: result.rows[0].forfait,

      statut: result.rows[0].statut,

      activation_status: result.rows[0].activation_status,

      expiration_at: result.rows[0].expiration_at

    });

 

    const date = new Intl.DateTimeFormat("en-GB", {

      timeZone: "Africa/Dakar",

      day: "2-digit",

      month: "2-digit",

      year: "numeric"

    }).format(result.rows[0].expiration_at);

 

    const heure = new Intl.DateTimeFormat("en-GB", {

      timeZone: "Africa/Dakar",

      hour: "2-digit",

      minute: "2-digit",

      second: "2-digit",

      hourCycle: "h23"

    }).format(result.rows[0].expiration_at);

 

    return res.type("text/plain").send(date + "|" + heure);

 

  } catch (error) {

    console.error("Erreur préparation activation :", error);

    return res.sendStatus(500);

  }

});

 

app.post("/api/mikrotik/confirm", async (req, res) => {

  const secret = (process.env.MIKROTIK_POLL_TOKEN || "").trim();

  const authorization = req.get("Authorization") || "";

  const token = authorization.replace(/^Bearer\s+/i, "");

 

  const a = Buffer.from(secret);

  const b = Buffer.from(token);

 

  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {

    return res.sendStatus(401);

  }

 

  const { id, username } = req.body || {};

 

  if (!id || !username) {

    console.warn("CONFIRM - requête incomplète");

    return res.sendStatus(400);

  }

 

  console.log("CONFIRM - demande reçue", { id: String(id), username });

 

  try {

    const result = await pool.query(

      `UPDATE paiements

       SET activation_status = 'activated',

           activated_at = NOW()

       WHERE id = $1

       AND hotspot_username = $2

       AND activation_status = 'processing'

       AND expiration_at IS NOT NULL

       RETURNING id`,

      [id, username]

    );

 

    if (result.rowCount === 0) {

      const diagnostic = await pool.query(

        `SELECT id, statut, activation_status, hotspot_username,

                expiration_at IS NOT NULL AS expiration_deja_definie

         FROM paiements WHERE id = $1`,

        [id]

      );

      console.warn("CONFIRM - aucune ligne mise à jour", diagnostic.rows[0] || "ID introuvable");

      return res.status(409).json({ success: false, error: "ACTIVATION_CONFLICT" });

    }

 

    console.log("CONFIRM - ticket activé", { id: String(id), username });

 

    return res.json({ success: true });

 

  } catch (error) {

    console.error("Erreur confirmation ticket :", error);

    return res.sendStatus(500);

  }

});

app.get("/health", (req, res) => {

  res.json({

    service: "AFRIKI SERVICE",

    status: "ok",

    mode: "test",

    paymentsEnabled: false,

    mikrotikConnected: false

  });

});

 

app.get("/plans", (req, res) => {

  res.json(forfaits);

});

app.post("/api/paiements", async (req, res) => {

  try {

if (process.env.PAYMENTS_ENABLED !== "true") {

  return res.status(503).json({

    erreur: "Les paiements sont actuellement désactivés."

  });

}

    const { forfait, moyen } = req.body || {};

 

    const plan = forfaits.find((p) => p.id === forfait);

 

    if (!plan || !["wave", "orange"].includes(moyen)) {

      return res.status(400).json({

        erreur: "Forfait ou moyen de paiement invalide"

      });

    }

const apiKey = (process.env.ORVLABS_API_KEY || "").trim();

    const apiUrl = process.env.ORVLABS_API_URL;

  console.log("Clé API chargée :", Boolean(apiKey));

console.log("Adresse API configurée :", Boolean(apiUrl));

console.log("Adresse API :", apiUrl || "NON CONFIGURÉE");

    console.log("VÉRIFICATION AFRIKI : VERSION ACTUALISÉE");

   if (!apiKey) {

      return res.status(503).json({

        erreur: "Clé de paiement de test indisponible"

      });

    }

 

    const reference =

      "AFRIKI-" + Date.now() + "-" +

      Math.random().toString(36).slice(2, 8);

 

    const response = await fetch(`${apiUrl}/v1/payments`, {

      method: "POST",

      headers: {

        "Authorization": `Bearer ${apiKey}`,

        "Content-Type": "application/json",

        "Idempotency-Key": reference

      },

      body: JSON.stringify({

        amount: String(plan.prix),

        currency: "XOF",

        rail: moyen === "wave" ? "sn_wave" : "sn_orange",

        merchant_reference: reference,

        return_url: "https://afriki-service-1.onrender.com/"

      })

    });

 

    const resultat = await response.json();

 

    if (!response.ok) {

      return res.status(response.status).json({

        erreur: "221 Pay n'a pas accepté la demande"

      });

    }

await pool.query(

  `INSERT INTO paiements

   (reference, paiement_id, forfait, montant, moyen, statut)

   VALUES ($1, $2, $3, $4, $5, $6)`,

  [

    reference,

    resultat.id,

    forfait,

    plan.prix,

    moyen,

    resultat.status || "pending"

  ]

);

    return res.json({

      statut: resultat.status,

      paiement: resultat.id,

      lien: resultat.checkout_url

    });

 

  } catch (erreur) {

    console.error("Erreur création paiement :", erreur.message);

 

    return res.status(500).json({

      erreur: "Erreur lors de la création du paiement"

    });

  }

});

app.get("/paiement", (req, res) => {

  res.send(`

    <!DOCTYPE html>

    <html lang="fr">

    <head>

      <meta charset="UTF-8">

      <meta name="viewport" content="width=device-width, initial-scale=1.0">

      <title>AFRIKI SERVICE - Paiement</title>

      <style>

        body {

          font-family: Arial, sans-serif;

          background: #f1f5f9;

          margin: 0;

          padding: 20px;

        }

        .container {

          max-width: 450px;

          margin: 30px auto;

          background: white;

          padding: 25px;

          border-radius: 12px;

          box-shadow: 0 3px 12px #0002;

        }

        h1 {

          text-align: center;

          color: #087443;

        }

        label {

          display: block;

          margin-top: 18px;

          font-weight: bold;

        }

        select, button {

          width: 100%;

          padding: 13px;

          margin-top: 8px;

          border-radius: 7px;

          font-size: 16px;

        }

        button {

          background: #087443;

          color: white;

          border: none;

          cursor: pointer;

          margin-top: 25px;

        }

        .info {

          background: #fff3cd;

          padding: 12px;

          border-radius: 7px;

          margin-top: 20px;

          text-align: center;

        }

      </style>

    </head>

    <body>

      <div class="container">

        <h1>AFRIKI SERVICE</h1>

        <p style="text-align:center">Choisissez votre forfait Internet</p>

 

        <form id="paymentForm">

          <label>Votre forfait</label>

          <select id="forfait" required>

            <option value="">Chargement des forfaits...</option>

          </select>

 

          <label>Moyen de paiement</label>

          <select id="moyen" required>

            <option value="wave">Wave</option>

            <option value="orange">Orange Money</option>

          </select>

 

          <button type="submit">Continuer</button>

        </form>

 

        <div class="info">

          Paiements actuellement en mode test.

          Aucun paiement réel ne sera effectué.

        </div>

 

        <p id="message"></p>

      </div>

 

      <script>

        fetch("/plans")

          .then(response => response.json())

          .then(plans => {

            const select = document.getElementById("forfait");

            select.innerHTML = '<option value="">Choisir un forfait</option>';

 

            plans.forEach(plan => {

              const option = document.createElement("option");

              option.value = plan.id;

              option.textContent = plan.nom + " - " + plan.prix + " FCFA";

              select.appendChild(option);

            });

          })

          .catch(() => {

            document.getElementById("message").textContent =

              "Impossible de charger les forfaits.";

          });

 

        document.getElementById("paymentForm").addEventListener("submit", async (e) => {

  e.preventDefault();

 

  const message = document.getElementById("message");

  message.textContent = "Préparation du paiement de test...";

 

  try {

    const response = await fetch("/api/paiements", {

      method: "POST",

      headers: {

        "Content-Type": "application/json"

      },

      body: JSON.stringify({

        forfait: document.getElementById("forfait").value,

        moyen: document.getElementById("moyen").value

      })

    });

 

    const resultat = await response.json();

 

    if (!response.ok) {

      throw new Error(resultat.erreur || "Paiement impossible");

    }

 

    if (!resultat.lien) {

      throw new Error("Lien de paiement absent.");

    }

 

    window.location.href = resultat.lien;

 

  } catch (erreur) {

    message.textContent = erreur.message;

  }

});

      </script>

    </body>

    </html>

  `);

});

const PORT = process.env.PORT || 3000;

 

app.listen(PORT, "0.0.0.0", () => {

  console.log("AFRIKI SERVICE démarré sur le port " + PORT);

});

