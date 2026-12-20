import { parseExpressionAt } from "acorn";

const globals = { undefined, NaN, Infinity };

const evaluate = (node, scope) => {
  if (!node) return null;
  switch (node.type) {
    case "Literal":
      return node.value;
    case "TemplateLiteral":
      return node.quasis.map((q) => q.value.cooked).join("");
    case "Identifier":
      return node.name in scope ? scope[node.name] : globals[node.name];
    case "UnaryExpression": {
      const v = evaluate(node.argument, scope);
      if (node.operator === "void") return undefined;
      if (node.operator === "-") return -v;
      if (node.operator === "!") return !v;
      return v;
    }
    case "ObjectExpression": {
      const obj = {};
      for (const prop of node.properties) {
        if (prop.type !== "Property") continue;
        obj[prop.key.name ?? prop.key.value] = evaluate(prop.value, scope);
      }
      return obj;
    }
    case "ArrayExpression":
      return node.elements.map((el) => evaluate(el, scope));
    case "CallExpression": {
      const fn = node.callee;
      if (
        fn.type !== "FunctionExpression" &&
        fn.type !== "ArrowFunctionExpression"
      )
        return null;
      const inner = { ...scope };
      fn.params.forEach((p, i) => {
        inner[p.name] = evaluate(node.arguments[i], scope);
      });
      if (fn.body.type !== "BlockStatement") return evaluate(fn.body, inner);
      const ret = fn.body.body.find((s) => s.type === "ReturnStatement");
      return evaluate(ret?.argument, inner);
    }
    default:
      return null;
  }
};

const SPECIAL = {
  "-1": undefined,
  "-3": NaN,
  "-4": Infinity,
  "-5": -Infinity,
  "-6": -0,
};

const unflatten = (values) => {
  const done = new Array(values.length);
  const keep = (i, v) => {
    done[i] = v;
    return v;
  };
  const get = (i) => {
    if (i < 0) return SPECIAL[i];
    if (i in done) return done[i];
    const v = values[i];
    if (!v || typeof v !== "object") return keep(i, v);
    if (!Array.isArray(v)) {
      const obj = {};
      done[i] = obj;
      for (const k in v) obj[k] = get(v[k]);
      return obj;
    }
    if (typeof v[0] !== "string") {
      const arr = new Array(v.length);
      done[i] = arr;
      v.forEach((n, j) => {
        if (n !== -2) arr[j] = get(n);
      });
      return arr;
    }
    const [tag, x] = v;
    if (tag === "Date") return keep(i, new Date(x));
    if (tag === "BigInt") return keep(i, BigInt(x));
    if (tag === "RegExp") return keep(i, new RegExp(x, v[2]));
    if (tag === "Set") {
      const set = new Set();
      done[i] = set;
      for (let j = 1; j < v.length; j++) set.add(get(v[j]));
      return set;
    }
    if (tag === "Map") {
      const map = new Map();
      done[i] = map;
      for (let j = 1; j < v.length; j += 2) map.set(get(v[j]), get(v[j + 1]));
      return map;
    }
    if (tag === "null") {
      const obj = Object.create(null);
      done[i] = obj;
      for (let j = 1; j < v.length; j += 2) obj[v[j]] = get(v[j + 1]);
      return obj;
    }
    return keep(i, null);
  };
  return get(0);
};

export const isBraveJson = (raw) => raw.startsWith('{"type":"data"');

export const braveNodes = (raw) => {
  if (isBraveJson(raw))
    return JSON.parse(raw).nodes.map((n) =>
      n?.type === "data" ? { ...n, data: unflatten(n.data) } : n,
    );
  const start = raw.indexOf("kit.start(");
  const match = /\bdata:\s*\[/g;
  match.lastIndex = start < 0 ? 0 : start;
  const found = match.exec(raw);
  if (!found) throw new Error("brave data block missing");
  const ast = parseExpressionAt(raw, found.index + found[0].length - 1, {
    ecmaVersion: 2022,
  });
  return evaluate(ast.expressions?.[0] ?? ast, {});
};

export const braveChallenge = (raw) => {
  try {
    return braveNodes(raw).find((n) => n?.data?.challengeSet)?.data
      .challengeSet;
  } catch {
    return null;
  }
};

export default function braveData(raw) {
  const page = braveNodes(raw).findLast(
    (n) => n?.type === "data" && (n.data?.body || n.data?.response),
  );
  if (!page) throw new Error("brave data block has no body");
  return page.data;
}
