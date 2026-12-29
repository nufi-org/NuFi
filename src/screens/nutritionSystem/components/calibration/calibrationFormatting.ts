export const formatSigned = (val: number): string =>
  val > 0 ? `+${val}` : `${val}`;

export const formatBullet = (text: string): string => `• ${text}`;
