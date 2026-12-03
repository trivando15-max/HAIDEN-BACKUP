const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField, REST, Routes, SlashCommandBuilder } = require('discord.js');
const express = require('express');
const axios = require('axios');
const fs = require('fs');
require('dotenv').config();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ]
});

const app = express();
const PORT = process.env.PORT || 3001;

const VERIFIED_FILE = './verified.json';
const VERIFIED_ROLE_ID = '1471612901507862653'; // Rol 🔰︙Verificado
let verifiedUsers = {};

if (fs.existsSync(VERIFIED_FILE)) {
  try {
    verifiedUsers = JSON.parse(fs.readFileSync(VERIFIED_FILE, 'utf8'));
  } catch (e) {
    verifiedUsers = {};
  }
}

function saveVerified() {
  fs.writeFileSync(VERIFIED_FILE, JSON.stringify(verifiedUsers, null, 2));
}

const commands = [
  new SlashCommandBuilder()
    .setName('verificacion')
    .setDescription('Manda el mensaje de verificación'),
  new SlashCommandBuilder()
    .setName('restaurar')
    .setDescription('Restaura los miembros verificados al servidor de respaldo')
].map(command => command.toJSON());

client.once('clientReady', async () => {
  console.log(`Bot de backup listo: ${client.user.tag}`);
  console.log(`Usuarios verificados cargados: ${Object.keys(verifiedUsers).length}`);

  const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
  try {
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
    console.log('Comandos registrados');
  } catch (error) {
    console.error('Error al registrar comandos:', error);
  }
});

client.on('messageCreate', async message => {
  if (message.author.bot) return;

  if (message.content === '!verificados') {
    const count = Object.keys(verifiedUsers).length;
    return message.reply(`Hay **${count}** usuarios verificados.`);
  }

  if (message.content === '!restaurar') {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return message.reply('No tenés permisos de administrador.');
    }

    const backupGuild = client.guilds.cache.get(process.env.BACKUP_GUILD_ID);
    if (!backupGuild) return message.reply('No encontré el servidor de respaldo.');

    let restored = 0;
    let failed = 0;

    for (const userId of Object.keys(verifiedUsers)) {
      try {
        await backupGuild.members.add(userId, { accessToken: verifiedUsers[userId].accessToken });
        restored++;
      } catch (err) {
        failed++;
      }
    }

    return message.reply(`Se intentó restaurar **${restored}** usuarios.\nFallidos: ${failed}`);
  }

  if (message.content.startsWith('!restaurar ')) {
    if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return message.reply('No tenés permisos de administrador.');
    }

    const args = message.content.split(/\s+/);
    const target = args[1];

    let userId = null;

    if (target.startsWith('<@') && target.endsWith('>')) {
      userId = target.replace(/[<@!>]/g, '');
    } else if (/^\d{17,19}$/.test(target)) {
      userId = target;
    } else {
      try {
        const members = await message.guild.members.fetch({ query: target, limit: 1 });
        const member = members.first();
        if (member) userId = member.id;
      } catch (e) {}
    }

    if (!userId) {
      return message.reply('No encontré a ese usuario. Usá una mención, el ID o el nombre de usuario.');
    }

    const data = verifiedUsers[userId];
    if (!data || !data.accessToken) {
      return message.reply(`El usuario <@${userId}> no está verificado o no tiene token.`);
    }

    const backupGuild = client.guilds.cache.get(process.env.BACKUP_GUILD_ID);
    if (!backupGuild) return message.reply('No encontré el servidor de respaldo.');

    try {
      await backupGuild.members.add(userId, { accessToken: data.accessToken });
      return message.reply(`Se restauró a <@${userId}>`);
    } catch (err) {
      return message.reply(`Error al restaurar: ${err.message}`);
    }
  }
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'verificacion') {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: 'No tenés permisos.', ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setTitle('# Ventajas de verificarte:')
      .setDescription(`🌐 Acceso completo al servidor.\n\n🎁 No perderte nunca ningún sorteo o promoción exclusiva\n\n🤖 Unirte al servidor de respaldo en caso de ser borrado\n\n☠️ Sin verificarte podrías perder el acceso al servidor.\n\n👣 ¿Cómo verificarte?\n\n1️⃣ Presiona el botón que aparece abajo.\n2️⃣ Sigue los pasos indicados.\n3️⃣ ¡Y listo! Tu cuenta estará verificada.`)
      .setColor('#5865F2')
      .setFooter({ text: 'Haiden Store 🌙' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel('Verifícate ahora')
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/api/oauth2/authorize?client_id=${process.env.CLIENT_ID}&redirect_uri=${encodeURIComponent(process.env.REDIRECT_URI)}&response_type=code&scope=identify%20guilds.join`)
    );

    await interaction.reply({ embeds: [embed], components: [row] });
  }

  if (interaction.commandName === 'restaurar') {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: 'No tenés permisos.', ephemeral: true });
    }

    await interaction.deferReply({ ephemeral: true });

    const backupGuild = client.guilds.cache.get(process.env.BACKUP_GUILD_ID);
    if (!backupGuild) {
      return interaction.editReply('No encontré el servidor de respaldo.');
    }

    let restored = 0;
    let failed = 0;

    for (const userId of Object.keys(verifiedUsers)) {
      try {
        await backupGuild.members.add(userId, { accessToken: verifiedUsers[userId].accessToken });
        restored++;
      } catch (err) {
        failed++;
      }
    }

    await interaction.editReply(`Se intentó restaurar **${restored}** usuarios.\nFallidos: ${failed}`);
  }
});

app.get('/callback', async (req, res) => {
  const code = req.query.code;
  if (!code) return res.send('Error: no se recibió el código.');

  try {
    const tokenResponse = await axios.post('https://discord.com/api/oauth2/token', new URLSearchParams({
      client_id: process.env.CLIENT_ID,
      client_secret: process.env.CLIENT_SECRET,
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: process.env.REDIRECT_URI
    }), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    const accessToken = tokenResponse.data.access_token;

    const userResponse = await axios.get('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    const userId = userResponse.data.id;
    const username = userResponse.data.username;

    verifiedUsers[userId] = {
      username,
      accessToken,
      verifiedAt: new Date().toISOString()
    };
    saveVerified();

    // === DAR EL ROL EN EL SERVIDOR PRINCIPAL ===
    try {
      const mainGuild = client.guilds.cache.get(process.env.MAIN_GUILD_ID) || client.guilds.cache.first();
      if (mainGuild) {
        const member = await mainGuild.members.fetch(userId).catch(() => null);
        if (member) {
          await member.roles.add(VERIFIED_ROLE_ID).catch(err => {
            console.log('No se pudo dar el rol de verificado:', err.message);
          });
        }
      }
    } catch (e) {
      console.log('Error dando rol de verificado:', e.message);
    }

    // Intentar agregar al servidor de respaldo
    try {
      const backupGuild = client.guilds.cache.get(process.env.BACKUP_GUILD_ID);
      if (backupGuild) {
        await backupGuild.members.add(userId, { accessToken });
      }
    } catch (e) {
      console.log('No se pudo agregar automáticamente al backup:', e.message);
    }

    res.send(`
      <html>
        <head>
          <title>Verificación exitosa</title>
          <meta name="viewport" content="width=device-width, initial-scale=1">
        </head>
        <body style="margin:0;background:#0f0f0f;color:white;font-family:Arial,sans-serif;text-align:center;">
          <img src="https://cdn.discordapp.com/banners/1470600033878544648/a_16014b5fb6939c883aa49b823f6feee3.gif?size=2048" style="width:100%;max-height:200px;object-fit:cover;">
          <img src="https://cdn.discordapp.com/icons/1470600033878544648/c70bcc1de212ee34d2119b190309538e.png?size=2048" style="width:100px;height:100px;border-radius:50%;margin-top:-50px;border:4px solid #0f0f0f;">
          <h1 style="margin-top:20px;">✅ Verificación exitosa</h1>
          <p>Ya estás verificado en <strong>Haiden Store</strong>.</p>
          <p style="color:#aaa;">Podés cerrar esta pestaña.</p>
        </body>
      </html>
    `);
  } catch (err) {
    console.error('Error en callback:', err.response?.data || err.message);
    res.send('Error al verificar. Intentá de nuevo.');
  }
});

app.listen(PORT, () => {
  console.log(`Servidor de verificación listo en puerto ${PORT}`);
});

client.login(process.env.TOKEN);
