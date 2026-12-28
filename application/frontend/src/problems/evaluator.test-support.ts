// A small independent calculator for the tests. It reads the language-neutral
// expressions of the generators (× ÷ − ( ) √, fractions such as 3/4, powers
// written with superscripts and a variable x) and returns the value. It does
// not share any code with the generators.

const TOKEN = /\s*(\d+\/\d+|\d+x|\d+|[+−×÷()√x]|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/y;
const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

export function evaluate(source: string, x = 0): number {
    const text = source.trim();
    const tokens: string[] = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < text.length) {
        const match = TOKEN.exec(text);
        if (!match) throw new Error(`reading expression failed at ${TOKEN.lastIndex}: ${text}`);
        tokens.push(match[1]);
    }

    let position = 0;
    const peek = (): string | undefined => tokens[position];
    const take = (): string => tokens[position++];

    const expression = (): number => {
        let value = term();
        while (peek() === '+' || peek() === '−') {
            value = take() === '+' ? value + term() : value - term();
        }
        return value;
    };
    const term = (): number => {
        let value = power();
        while (peek() === '×' || peek() === '÷') {
            value = take() === '×' ? value * power() : value / power();
        }
        return value;
    };
    const power = (): number => {
        const base = atom();
        const next = peek();
        if (next !== undefined && SUPERSCRIPTS.includes(next[0])) {
            take();
            const exponent = Number([...next].map((digit) => SUPERSCRIPTS.indexOf(digit)).join(''));
            return Math.pow(base, exponent);
        }
        return base;
    };
    const atom = (): number => {
        const token = take();
        if (token === undefined) throw new Error(`unexpected end of expression: ${text}`);
        if (token === '−') return -atom();
        if (token === '(') {
            const value = expression();
            if (take() !== ')') throw new Error(`missing closing bracket: ${text}`);
            return value;
        }
        if (token === '√') return Math.sqrt(atom());
        if (token === 'x') return x;
        if (token.endsWith('x')) return Number(token.slice(0, -1)) * x;
        if (token.includes('/')) {
            const [numerator, denominator] = token.split('/').map(Number);
            return numerator / denominator;
        }
        return Number(token);
    };

    const value = expression();
    if (position !== tokens.length) throw new Error(`unexpected token ${peek()} in: ${text}`);
    return value;
}

// evaluateEquation returns the difference of both sides at x. It is zero when x solves the equation.
export function evaluateEquation(equation: string, x: number): number {
    const [left, right] = equation.split('=');
    return evaluate(left, x) - evaluate(right, x);
}
