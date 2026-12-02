const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder, REST, Routes, PermissionFlagsBits } = require('discord.js');
const express = require('express');
const fs = require('fs');
const axios = require('axios');
require('dotenv').config();

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] });

const VERIFIED_FILE = './verified.json';
const BACKUP_GUILD_ID = '1511459830605414471';
const VERIFIED_ROLE_ID = '1471612901507862653';
const REDIRECT_URI = 'https://haidenstore.online/callback';

let verifiedUsers = {};
if (fs.existsSync(VERIFIED_FILE)) {
  try {
    verifiedUsers = JSON.parse(fs.readFileSync(VERIFIED_FILE, 'utf8'));
  } catch {
    verifiedUsers = {};
  }
}

function saveVerified() {
  fs.writeFileSync(VERIFIED_FILE, JSON.stringify(verifiedUsers, null, 2));
}

const app = express();
const PORT = process.env.PORT || 3001;

app.get('/', (req, res) => {
  res.send('Backup bot online');
});

app.get('/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) {
    return res.send('Error: No se recibió código.');
  }

  try {
    const tokenRes = await axios.post('https://discord.com/api/oauth2/token', new URLSearchParams({
      client_id: process.env.CLIENT_ID,
      client_secret: process.env.CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI
    }), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    const accessToken = tokenRes.data.access_token;

    const userRes = await axios.get('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    const user = userRes.data;
    verifiedUsers[user.id] = {
      username: user.username,
      verifiedAt: new Date().toISOString()
    };
    saveVerified();

    // Intentar dar el rol
    try {
      const guild = client.guilds.cache.first();
      if (guild && VERIFIED_ROLE_ID) {
        const member = await guild.members.fetch(user.id).catch(() => null);
        if (member) {
          await member.roles.add(VERIFIED_ROLE_ID).catch(() => {});
        }
      }
    } catch {}

    // Página de éxito linda
    res.send(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Verificación exitosa</title>
        <style>
          body {
            margin: 0;
            padding: 0;
            background: #0f0f1a;
            color: white;
            font-family: Arial, sans-serif;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
          }
          .container {
            text-align: center;
            background: #1a1a2e;
            padding: 40px;
            border-radius: 16px;
            max-width: 500px;
            width: 90%;
          }
          .banner {
            width: 100%;
            border-radius: 12px;
            margin-bottom: 20px;
          }
          .icon {
            width: 80px;
            height: 80px;
            border-radius: 50%;
            margin-bottom: 15px;
          }
          h1 { margin: 10px 0; }
          p { color: #ccc; }
        </style>
      </head>
      <body>
        <div class="container">
          <img class="banner" src="https://cdn.discordapp.com/banners/1470600033878544648/a_16014b5fb6939c883aa49b823f6feee3.gif?size=1024" alt="Banner">
          <img class="icon" src="https://cdn.discordapp.com/icons/1470600033878544648/c70bcc1de212ee34d2119b190309538e.png?size=256" alt="Icon">
          <h1>✅ Verificación exitosa</h1>
          <p>Ya estás verificado en <strong>Haiden Store</strong>.</p>
          <p>Podés cerrar esta pestaña y volver a Discord.</p>
        </div>
      </body>
      </html>
    `);
  } catch (err) {
    console.error('Error en callback:', err.response?.data || err.message);
    res.send(`
      <html>
        <body style="background:#1a1a2e;color:white;text-align:center;padding:50px;font-family:Arial;">
          <h1>Error al verificar</h1>
          <p>Intentá de nuevo más tarde.</p>
        </body>
      </html>
    `);
  }
});

app.listen(PORT, () => {
  console.log(`Servidor de verificación listo en puerto ${PORT}`);
});

client.once('ready', async () => {
  console.log(`Bot de backup listo: ${client.user.tag}`);

  const commands = [
    new SlashCommandBuilder()
      .setName('restaurar')
      .setDescription('Restaura los miembros verificados al servidor de respaldo')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    new SlashCommandBuilder()
      .setName('verificacion')
      .setDescription('Manda el mensaje de verificación')
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  ].map(c => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
  try {
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
    console.log('Comandos registrados');
  } catch (e) {
    console.error(e);
  }
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'verificacion') {
    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle('🛡️ ¡VERIFICACIÓN OBLIGATORIA!')
      .setDescription(
        `# Ventajas de verificarte:\n\n` +
        `🌐 Acceso completo al servidor.\n\n` +
        `🎁 No perderte nunca ningun sorteo o promocion exclusiva\n\n` +
        `🤖 Unirte al servidor de respaldo en caso de ser borrado\n\n` +
        `☠️ Sin verificarte podrías perder el acceso al servidor.\n\n` +
        `👣 ¿Cómo verificarte?\n\n` +
        `1️⃣ Presiona el botón que aparece abajo.\n` +
        `2️⃣ Sigue los pasos indicados.\n` +
        `3️⃣ ¡Y listo! Tu cuenta estará verificada.`
      )
      .setFooter({ text: 'Haiden Store 🌙' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('Verificate ahora')
        .setStyle(ButtonStyle.Link)
        .setURL('https://discord.com/oauth2/authorize?client_id=1574932296010702849&redirect_uri=https%3A%2F%2Fhaidenstore.online%2Fcallback&response_type=code&scope=identify')
    );

    await interaction.reply({ embeds: [embed], components: [row] });
  }

  if (interaction.commandName === 'restaurar') {
    await interaction.deferReply({ ephemeral: true });

    const backupGuild = client.guilds.cache.get(BACKUP_GUILD_ID);
    if (!backupGuild) return interaction.editReply('No estoy en el servidor de respaldo.');

    let count = 0;
    for (const userId of Object.keys(verifiedUsers)) {
      try {
        await backupGuild.members.add(userId);
        count++;
      } catch {}
    }

    await interaction.editReply(`Se intentó restaurar ${count} usuarios al servidor de respaldo.`);
  }
});

client.login(process.env.DISCORD_TOKEN);