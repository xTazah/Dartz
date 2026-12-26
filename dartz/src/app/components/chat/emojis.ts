/** One tap away when reacting. */
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎯", "🔥", "😮"];

const list = (emojis: string) => emojis.split(" ");

export const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  { label: "At the oche", emojis: list("🎯 🔥 💯 🏆 🥇 🥈 🥉 🍀 🍺 🍻 🎉 👑 🚀 💥 ⚡ 💪 🧊 💀") },
  {
    label: "Faces",
    emojis: list("😀 😄 😁 😅 😂 🤣 😊 😉 😍 😘 😋 😜 🤪 🤓 😎 🥳 🤔 🤨 😐 🙄 😏 😬 😴 🤯 😮 😱 😳 🥺 😢 😭 😤 😡 🤬 🤡 👻 🤖"),
  },
  { label: "Gestures", emojis: list("👍 👎 👏 🙌 🙏 🤝 👊 ✌️ 🤞 🤘 👌 👋 🫡 🤷 🤦 👀 💪 🫶") },
  { label: "Hearts and signs", emojis: list("❤️ 🧡 💛 💚 💙 💜 🖤 💔 ✅ ❌ ❓ ❗ ⭐ ✨ 💤 🎵") },
];
