export type Operator = '+' | '-' | '*' | '/';

export interface Expression {
    value: number;
    operators: Operator[];
    operands: number[];
    hasBrackets: boolean;
    // key is the normalised text, so equal picks can be counted.
    key: string;
}

const MAX_LENGTH = 40;
const MAX_OPERAND = 1_000_000;

const operatorSymbols: Record<string, Operator> = {
    '+': '+',
    '-': '-',
    '\u2212': '-',
    '*': '*',
    '\u00d7': '*',
    '\u00b7': '*',
    '/': '/',
    ':': '/',
    '\u00f7': '/',
};

type Token = { kind: 'number'; value: number } | { kind: 'operator'; value: Operator } | { kind: 'open' } | { kind: 'close' };

// parseExpression reads a sum, difference, product or quotient of numbers
// with brackets. It never evaluates the text as code. It returns null when
// the text is not a valid expression.
export function parseExpression(text: string): Expression | null {
    const compact = text.replace(/\s+/g, '');
    if (compact === '' || compact.length > MAX_LENGTH) return null;
    const tokens = tokenize(compact);
    if (tokens === null) return null;

    const parser = new Parser(tokens);
    const value = parser.expression();
    if (value === null || !parser.atEnd() || !Number.isFinite(value)) return null;

    const key = tokens.map(tokenText).join('');
    return { value, operators: parser.operators, operands: parser.operands, hasBrackets: parser.hasBrackets, key };
}

function tokenize(text: string): Token[] | null {
    const tokens: Token[] = [];
    let i = 0;
    while (i < text.length) {
        const char = text[i];
        if (char === '(') tokens.push({ kind: 'open' });
        else if (char === ')') tokens.push({ kind: 'close' });
        else if (operatorSymbols[char] !== undefined) tokens.push({ kind: 'operator', value: operatorSymbols[char] });
        else {
            const match = /^\d+(?:[.,]\d+)?/.exec(text.slice(i));
            if (match === null) return null;
            const value = Number(match[0].replace(',', '.'));
            if (value > MAX_OPERAND) return null;
            tokens.push({ kind: 'number', value });
            i += match[0].length;
            continue;
        }
        i++;
    }
    return tokens;
}

function tokenText(token: Token): string {
    if (token.kind === 'number') return String(token.value);
    if (token.kind === 'operator') return token.value;
    return token.kind === 'open' ? '(' : ')';
}

class Parser {
    readonly operators: Operator[] = [];
    readonly operands: number[] = [];
    hasBrackets = false;
    private position = 0;

    constructor(private readonly tokens: Token[]) {}

    atEnd(): boolean {
        return this.position === this.tokens.length;
    }

    expression(): number | null {
        let left = this.term();
        while (left !== null && this.peekOperator('+', '-')) {
            const operator = this.takeOperator();
            const right = this.term();
            if (right === null) return null;
            left = operator === '+' ? left + right : left - right;
        }
        return left;
    }

    private term(): number | null {
        let left = this.factor();
        while (left !== null && this.peekOperator('*', '/')) {
            const operator = this.takeOperator();
            const right = this.factor();
            if (right === null || (operator === '/' && right === 0)) return null;
            left = operator === '*' ? left * right : left / right;
        }
        return left;
    }

    private factor(): number | null {
        const token = this.tokens[this.position];
        if (token === undefined) return null;
        if (token.kind === 'number') {
            this.position++;
            this.operands.push(token.value);
            return token.value;
        }
        if (token.kind !== 'open') return null;
        this.position++;
        this.hasBrackets = true;
        const inner = this.expression();
        if (inner === null || this.tokens[this.position]?.kind !== 'close') return null;
        this.position++;
        return inner;
    }

    private peekOperator(...wanted: Operator[]): boolean {
        const token = this.tokens[this.position];
        return token !== undefined && token.kind === 'operator' && wanted.includes(token.value);
    }

    private takeOperator(): Operator {
        const token = this.tokens[this.position++];
        const operator = token.kind === 'operator' ? token.value : '+';
        this.operators.push(operator);
        return operator;
    }
}
