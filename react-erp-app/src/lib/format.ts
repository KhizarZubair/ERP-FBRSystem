export function decimal(value: string | number | null | undefined, places = 2): string {
    const number = Number(value ?? 0);
    return Number.isFinite(number) ? number.toFixed(places) : (0).toFixed(places);
}
