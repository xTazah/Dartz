class IdGenerator {
  // No O/0 or I/1/L: codes are read out loud and typed in by somebody else.
  private static readonly characters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

  // Lobby codes double as the only "secret" needed to join a lobby, so they use
  // a CSPRNG and enough length (31^8 ~ 8.5e11) to make guessing impractical.
  static generateId(length: number = 8): string {
    const chars = this.characters;
    const limit = 256 - (256 % chars.length); // reject bytes that would bias the result
    let result = "";
    while (result.length < length) {
      const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i];
        if (b < limit) result += chars[b % chars.length];
        if (result.length === length) break;
      }
    }
    return result;
  }
}

export default IdGenerator;
