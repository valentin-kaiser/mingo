const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const TRANSPARENT = '.';

// pixelSvg draws a sprite from rows of characters. Each character is one pixel
// of the palette; a dot is transparent. Runs of one colour become one rect.
export function pixelSvg(rows: readonly string[], palette: Record<string, string>): string {
    const width = rows[0].length;
    const rects: string[] = [];
    rows.forEach((row, y) => {
        let x = 0;
        while (x < width) {
            const key = row[x];
            let end = x;
            while (end < width && row[end] === key) end++;
            if (key !== TRANSPARENT) rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${palette[key]}"/>`);
            x = end;
        }
    });
    return `<svg xmlns="${SVG_NAMESPACE}" class="pixel" viewBox="0 0 ${width} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}
