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
    .setDescription('Restaura los miembros verificados al servidor de respaldo'),
  new SlashCommandBuilder()
    .setName('restaurar-miembro')
    .setDescription('Restaura un miembro específico')
    .addUserOption(option => option.setName('usuario').setDescription('Usuario a restaurar').setRequired(true))
].map(command => command.toJSON());

client.once('clientReady', async () => {
  console.log(`Bot de backup listo: ${client.user.tag}`);

  const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);

  try {
    console.log('Registrando comandos...');
    await rest.put(
      Routes.applicationCommands(client.user.id),
      { body: commands }
    );
    console.log('Comandos registrados correctamente');
  } catch (error) {
    console.error('Error al registrar comandos:', error);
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
      return interaction.editReply('No encontré el servidor de respaldo. Verificá el BACKUP_GUILD_ID.');
    }

    let restored = 0;
    let failed = 0;

    for (const userId of Object.keys(verifiedUsers)) {
      try {
        await backupGuild.members.add(userId, { accessToken: verifiedUsers[userId].accessToken });
        restored++;
      } catch (err) {
        failed++;
        console.log(`No se pudo restaurar ${userId}:`, err.message);
      }
    }

    await interaction.editReply(`Se intentó restaurar **${restored}** usuarios al servidor de respaldo.\nFallidos: ${failed}`);
  }

  if (interaction.commandName === 'restaurar-miembro') {
    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: 'No tenés permisos.', ephemeral: true });
    }

    const user = interaction.options.getUser('usuario');
    const data = verifiedUsers[user.id];

    if (!data || !data.accessToken) {
      return interaction.reply({ content: 'Ese usuario no está verificado o no tiene token.', ephemeral: true });
    }

    const backupGuild = client.guilds.cache.get(process.env.BACKUP_GUILD_ID);
    if (!backupGuild) {
      return interaction.reply({ content: 'No encontré el servidor de respaldo.', ephemeral: true });
    }

    try {
      await backupGuild.members.add(user.id, { accessToken: data.accessToken });
      await interaction.reply({ content: `Se restauró a ${user.tag}`, ephemeral: true });
    } catch (err) {
      await interaction.reply({ content: `Error al restaurar: ${err.message}`, ephemeral: true });
    }
  }
});

client.on('messageCreate', async message => {
  if (message.author.bot) return;
  if (message.content === '!verificados') {
    const count = Object.keys(verifiedUsers).length;
    await message.reply(`Hay **${count}** usuarios verificados.`);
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

    try {
      const backupGuild = client.guilds.cache.get(process.env.BACKUP_GUILD_ID);
      if (backupGuild) {
        await backupGuild.members.add(userId, { accessToken });
      }
    } catch (e) {
      console.log('No se pudo agregar automáticamente:', e.message);
    }

    res.send(`
      <html>
        <body style="background:#0f0f0f;color:white;font-family:Arial;text-align:center;padding:50px;">
          <h1>✅ Verificación exitosa</h1>
          <p>Ya estás verificado en Haiden Store.</p>
          <p>Podés cerrar esta pestaña.</p>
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
