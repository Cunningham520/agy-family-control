var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/sync-detached.ts
import fs18 from "node:fs";
import os9 from "node:os";
import path17 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// ../core/dist/schemas.js
import net from "node:net";

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/external.js
var external_exports = {};
__export(external_exports, {
  BRAND: () => BRAND,
  DIRTY: () => DIRTY,
  EMPTY_PATH: () => EMPTY_PATH,
  INVALID: () => INVALID,
  NEVER: () => NEVER,
  OK: () => OK,
  ParseStatus: () => ParseStatus,
  Schema: () => ZodType,
  ZodAny: () => ZodAny,
  ZodArray: () => ZodArray,
  ZodBigInt: () => ZodBigInt,
  ZodBoolean: () => ZodBoolean,
  ZodBranded: () => ZodBranded,
  ZodCatch: () => ZodCatch,
  ZodDate: () => ZodDate,
  ZodDefault: () => ZodDefault,
  ZodDiscriminatedUnion: () => ZodDiscriminatedUnion,
  ZodEffects: () => ZodEffects,
  ZodEnum: () => ZodEnum,
  ZodError: () => ZodError,
  ZodFirstPartyTypeKind: () => ZodFirstPartyTypeKind,
  ZodFunction: () => ZodFunction,
  ZodIntersection: () => ZodIntersection,
  ZodIssueCode: () => ZodIssueCode,
  ZodLazy: () => ZodLazy,
  ZodLiteral: () => ZodLiteral,
  ZodMap: () => ZodMap,
  ZodNaN: () => ZodNaN,
  ZodNativeEnum: () => ZodNativeEnum,
  ZodNever: () => ZodNever,
  ZodNull: () => ZodNull,
  ZodNullable: () => ZodNullable,
  ZodNumber: () => ZodNumber,
  ZodObject: () => ZodObject,
  ZodOptional: () => ZodOptional,
  ZodParsedType: () => ZodParsedType,
  ZodPipeline: () => ZodPipeline,
  ZodPromise: () => ZodPromise,
  ZodReadonly: () => ZodReadonly,
  ZodRecord: () => ZodRecord,
  ZodSchema: () => ZodType,
  ZodSet: () => ZodSet,
  ZodString: () => ZodString,
  ZodSymbol: () => ZodSymbol,
  ZodTransformer: () => ZodEffects,
  ZodTuple: () => ZodTuple,
  ZodType: () => ZodType,
  ZodUndefined: () => ZodUndefined,
  ZodUnion: () => ZodUnion,
  ZodUnknown: () => ZodUnknown,
  ZodVoid: () => ZodVoid,
  addIssueToContext: () => addIssueToContext,
  any: () => anyType,
  array: () => arrayType,
  bigint: () => bigIntType,
  boolean: () => booleanType,
  coerce: () => coerce,
  custom: () => custom,
  date: () => dateType,
  datetimeRegex: () => datetimeRegex,
  defaultErrorMap: () => en_default,
  discriminatedUnion: () => discriminatedUnionType,
  effect: () => effectsType,
  enum: () => enumType,
  function: () => functionType,
  getErrorMap: () => getErrorMap,
  getParsedType: () => getParsedType,
  instanceof: () => instanceOfType,
  intersection: () => intersectionType,
  isAborted: () => isAborted,
  isAsync: () => isAsync,
  isDirty: () => isDirty,
  isValid: () => isValid,
  late: () => late,
  lazy: () => lazyType,
  literal: () => literalType,
  makeIssue: () => makeIssue,
  map: () => mapType,
  nan: () => nanType,
  nativeEnum: () => nativeEnumType,
  never: () => neverType,
  null: () => nullType,
  nullable: () => nullableType,
  number: () => numberType,
  object: () => objectType,
  objectUtil: () => objectUtil,
  oboolean: () => oboolean,
  onumber: () => onumber,
  optional: () => optionalType,
  ostring: () => ostring,
  pipeline: () => pipelineType,
  preprocess: () => preprocessType,
  promise: () => promiseType,
  quotelessJson: () => quotelessJson,
  record: () => recordType,
  set: () => setType,
  setErrorMap: () => setErrorMap,
  strictObject: () => strictObjectType,
  string: () => stringType,
  symbol: () => symbolType,
  transformer: () => effectsType,
  tuple: () => tupleType,
  undefined: () => undefinedType,
  union: () => unionType,
  unknown: () => unknownType,
  util: () => util,
  void: () => voidType
});

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/helpers/util.js
var util;
(function(util2) {
  util2.assertEqual = (_) => {
  };
  function assertIs(_arg) {
  }
  util2.assertIs = assertIs;
  function assertNever(_x) {
    throw new Error();
  }
  util2.assertNever = assertNever;
  util2.arrayToEnum = (items) => {
    const obj = {};
    for (const item of items) {
      obj[item] = item;
    }
    return obj;
  };
  util2.getValidEnumValues = (obj) => {
    const validKeys = util2.objectKeys(obj).filter((k) => typeof obj[obj[k]] !== "number");
    const filtered = {};
    for (const k of validKeys) {
      filtered[k] = obj[k];
    }
    return util2.objectValues(filtered);
  };
  util2.objectValues = (obj) => {
    return util2.objectKeys(obj).map(function(e) {
      return obj[e];
    });
  };
  util2.objectKeys = typeof Object.keys === "function" ? (obj) => Object.keys(obj) : (object) => {
    const keys = [];
    for (const key in object) {
      if (Object.prototype.hasOwnProperty.call(object, key)) {
        keys.push(key);
      }
    }
    return keys;
  };
  util2.find = (arr, checker) => {
    for (const item of arr) {
      if (checker(item))
        return item;
    }
    return void 0;
  };
  util2.isInteger = typeof Number.isInteger === "function" ? (val) => Number.isInteger(val) : (val) => typeof val === "number" && Number.isFinite(val) && Math.floor(val) === val;
  function joinValues(array, separator = " | ") {
    return array.map((val) => typeof val === "string" ? `'${val}'` : val).join(separator);
  }
  util2.joinValues = joinValues;
  util2.jsonStringifyReplacer = (_, value) => {
    if (typeof value === "bigint") {
      return value.toString();
    }
    return value;
  };
})(util || (util = {}));
var objectUtil;
(function(objectUtil2) {
  objectUtil2.mergeShapes = (first, second) => {
    return {
      ...first,
      ...second
      // second overwrites first
    };
  };
})(objectUtil || (objectUtil = {}));
var ZodParsedType = util.arrayToEnum([
  "string",
  "nan",
  "number",
  "integer",
  "float",
  "boolean",
  "date",
  "bigint",
  "symbol",
  "function",
  "undefined",
  "null",
  "array",
  "object",
  "unknown",
  "promise",
  "void",
  "never",
  "map",
  "set"
]);
var getParsedType = (data) => {
  const t = typeof data;
  switch (t) {
    case "undefined":
      return ZodParsedType.undefined;
    case "string":
      return ZodParsedType.string;
    case "number":
      return Number.isNaN(data) ? ZodParsedType.nan : ZodParsedType.number;
    case "boolean":
      return ZodParsedType.boolean;
    case "function":
      return ZodParsedType.function;
    case "bigint":
      return ZodParsedType.bigint;
    case "symbol":
      return ZodParsedType.symbol;
    case "object":
      if (Array.isArray(data)) {
        return ZodParsedType.array;
      }
      if (data === null) {
        return ZodParsedType.null;
      }
      if (data.then && typeof data.then === "function" && data.catch && typeof data.catch === "function") {
        return ZodParsedType.promise;
      }
      if (typeof Map !== "undefined" && data instanceof Map) {
        return ZodParsedType.map;
      }
      if (typeof Set !== "undefined" && data instanceof Set) {
        return ZodParsedType.set;
      }
      if (typeof Date !== "undefined" && data instanceof Date) {
        return ZodParsedType.date;
      }
      return ZodParsedType.object;
    default:
      return ZodParsedType.unknown;
  }
};

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/ZodError.js
var ZodIssueCode = util.arrayToEnum([
  "invalid_type",
  "invalid_literal",
  "custom",
  "invalid_union",
  "invalid_union_discriminator",
  "invalid_enum_value",
  "unrecognized_keys",
  "invalid_arguments",
  "invalid_return_type",
  "invalid_date",
  "invalid_string",
  "too_small",
  "too_big",
  "invalid_intersection_types",
  "not_multiple_of",
  "not_finite"
]);
var quotelessJson = (obj) => {
  const json = JSON.stringify(obj, null, 2);
  return json.replace(/"([^"]+)":/g, "$1:");
};
var ZodError = class _ZodError extends Error {
  get errors() {
    return this.issues;
  }
  constructor(issues) {
    super();
    this.issues = [];
    this.addIssue = (sub) => {
      this.issues = [...this.issues, sub];
    };
    this.addIssues = (subs = []) => {
      this.issues = [...this.issues, ...subs];
    };
    const actualProto = new.target.prototype;
    if (Object.setPrototypeOf) {
      Object.setPrototypeOf(this, actualProto);
    } else {
      this.__proto__ = actualProto;
    }
    this.name = "ZodError";
    this.issues = issues;
  }
  format(_mapper) {
    const mapper = _mapper || function(issue) {
      return issue.message;
    };
    const fieldErrors = { _errors: [] };
    const processError = (error) => {
      for (const issue of error.issues) {
        if (issue.code === "invalid_union") {
          issue.unionErrors.map(processError);
        } else if (issue.code === "invalid_return_type") {
          processError(issue.returnTypeError);
        } else if (issue.code === "invalid_arguments") {
          processError(issue.argumentsError);
        } else if (issue.path.length === 0) {
          fieldErrors._errors.push(mapper(issue));
        } else {
          let curr = fieldErrors;
          let i = 0;
          while (i < issue.path.length) {
            const el = issue.path[i];
            const terminal = i === issue.path.length - 1;
            if (!terminal) {
              curr[el] = curr[el] || { _errors: [] };
            } else {
              curr[el] = curr[el] || { _errors: [] };
              curr[el]._errors.push(mapper(issue));
            }
            curr = curr[el];
            i++;
          }
        }
      }
    };
    processError(this);
    return fieldErrors;
  }
  static assert(value) {
    if (!(value instanceof _ZodError)) {
      throw new Error(`Not a ZodError: ${value}`);
    }
  }
  toString() {
    return this.message;
  }
  get message() {
    return JSON.stringify(this.issues, util.jsonStringifyReplacer, 2);
  }
  get isEmpty() {
    return this.issues.length === 0;
  }
  flatten(mapper = (issue) => issue.message) {
    const fieldErrors = {};
    const formErrors = [];
    for (const sub of this.issues) {
      if (sub.path.length > 0) {
        const firstEl = sub.path[0];
        fieldErrors[firstEl] = fieldErrors[firstEl] || [];
        fieldErrors[firstEl].push(mapper(sub));
      } else {
        formErrors.push(mapper(sub));
      }
    }
    return { formErrors, fieldErrors };
  }
  get formErrors() {
    return this.flatten();
  }
};
ZodError.create = (issues) => {
  const error = new ZodError(issues);
  return error;
};

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/locales/en.js
var errorMap = (issue, _ctx) => {
  let message;
  switch (issue.code) {
    case ZodIssueCode.invalid_type:
      if (issue.received === ZodParsedType.undefined) {
        message = "Required";
      } else {
        message = `Expected ${issue.expected}, received ${issue.received}`;
      }
      break;
    case ZodIssueCode.invalid_literal:
      message = `Invalid literal value, expected ${JSON.stringify(issue.expected, util.jsonStringifyReplacer)}`;
      break;
    case ZodIssueCode.unrecognized_keys:
      message = `Unrecognized key(s) in object: ${util.joinValues(issue.keys, ", ")}`;
      break;
    case ZodIssueCode.invalid_union:
      message = `Invalid input`;
      break;
    case ZodIssueCode.invalid_union_discriminator:
      message = `Invalid discriminator value. Expected ${util.joinValues(issue.options)}`;
      break;
    case ZodIssueCode.invalid_enum_value:
      message = `Invalid enum value. Expected ${util.joinValues(issue.options)}, received '${issue.received}'`;
      break;
    case ZodIssueCode.invalid_arguments:
      message = `Invalid function arguments`;
      break;
    case ZodIssueCode.invalid_return_type:
      message = `Invalid function return type`;
      break;
    case ZodIssueCode.invalid_date:
      message = `Invalid date`;
      break;
    case ZodIssueCode.invalid_string:
      if (typeof issue.validation === "object") {
        if ("includes" in issue.validation) {
          message = `Invalid input: must include "${issue.validation.includes}"`;
          if (typeof issue.validation.position === "number") {
            message = `${message} at one or more positions greater than or equal to ${issue.validation.position}`;
          }
        } else if ("startsWith" in issue.validation) {
          message = `Invalid input: must start with "${issue.validation.startsWith}"`;
        } else if ("endsWith" in issue.validation) {
          message = `Invalid input: must end with "${issue.validation.endsWith}"`;
        } else {
          util.assertNever(issue.validation);
        }
      } else if (issue.validation !== "regex") {
        message = `Invalid ${issue.validation}`;
      } else {
        message = "Invalid";
      }
      break;
    case ZodIssueCode.too_small:
      if (issue.type === "array")
        message = `Array must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `more than`} ${issue.minimum} element(s)`;
      else if (issue.type === "string")
        message = `String must contain ${issue.exact ? "exactly" : issue.inclusive ? `at least` : `over`} ${issue.minimum} character(s)`;
      else if (issue.type === "number")
        message = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "bigint")
        message = `Number must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${issue.minimum}`;
      else if (issue.type === "date")
        message = `Date must be ${issue.exact ? `exactly equal to ` : issue.inclusive ? `greater than or equal to ` : `greater than `}${new Date(Number(issue.minimum))}`;
      else
        message = "Invalid input";
      break;
    case ZodIssueCode.too_big:
      if (issue.type === "array")
        message = `Array must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `less than`} ${issue.maximum} element(s)`;
      else if (issue.type === "string")
        message = `String must contain ${issue.exact ? `exactly` : issue.inclusive ? `at most` : `under`} ${issue.maximum} character(s)`;
      else if (issue.type === "number")
        message = `Number must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "bigint")
        message = `BigInt must be ${issue.exact ? `exactly` : issue.inclusive ? `less than or equal to` : `less than`} ${issue.maximum}`;
      else if (issue.type === "date")
        message = `Date must be ${issue.exact ? `exactly` : issue.inclusive ? `smaller than or equal to` : `smaller than`} ${new Date(Number(issue.maximum))}`;
      else
        message = "Invalid input";
      break;
    case ZodIssueCode.custom:
      message = `Invalid input`;
      break;
    case ZodIssueCode.invalid_intersection_types:
      message = `Intersection results could not be merged`;
      break;
    case ZodIssueCode.not_multiple_of:
      message = `Number must be a multiple of ${issue.multipleOf}`;
      break;
    case ZodIssueCode.not_finite:
      message = "Number must be finite";
      break;
    default:
      message = _ctx.defaultError;
      util.assertNever(issue);
  }
  return { message };
};
var en_default = errorMap;

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/errors.js
var overrideErrorMap = en_default;
function setErrorMap(map) {
  overrideErrorMap = map;
}
function getErrorMap() {
  return overrideErrorMap;
}

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/helpers/parseUtil.js
var makeIssue = (params) => {
  const { data, path: path18, errorMaps, issueData } = params;
  const fullPath = [...path18, ...issueData.path || []];
  const fullIssue = {
    ...issueData,
    path: fullPath
  };
  if (issueData.message !== void 0) {
    return {
      ...issueData,
      path: fullPath,
      message: issueData.message
    };
  }
  let errorMessage = "";
  const maps = errorMaps.filter((m) => !!m).slice().reverse();
  for (const map of maps) {
    errorMessage = map(fullIssue, { data, defaultError: errorMessage }).message;
  }
  return {
    ...issueData,
    path: fullPath,
    message: errorMessage
  };
};
var EMPTY_PATH = [];
function addIssueToContext(ctx, issueData) {
  const overrideMap = getErrorMap();
  const issue = makeIssue({
    issueData,
    data: ctx.data,
    path: ctx.path,
    errorMaps: [
      ctx.common.contextualErrorMap,
      // contextual error map is first priority
      ctx.schemaErrorMap,
      // then schema-bound map if available
      overrideMap,
      // then global override map
      overrideMap === en_default ? void 0 : en_default
      // then global default map
    ].filter((x) => !!x)
  });
  ctx.common.issues.push(issue);
}
var ParseStatus = class _ParseStatus {
  constructor() {
    this.value = "valid";
  }
  dirty() {
    if (this.value === "valid")
      this.value = "dirty";
  }
  abort() {
    if (this.value !== "aborted")
      this.value = "aborted";
  }
  static mergeArray(status, results) {
    const arrayValue = [];
    for (const s of results) {
      if (s.status === "aborted")
        return INVALID;
      if (s.status === "dirty")
        status.dirty();
      arrayValue.push(s.value);
    }
    return { status: status.value, value: arrayValue };
  }
  static async mergeObjectAsync(status, pairs) {
    const syncPairs = [];
    for (const pair of pairs) {
      const key = await pair.key;
      const value = await pair.value;
      syncPairs.push({
        key,
        value
      });
    }
    return _ParseStatus.mergeObjectSync(status, syncPairs);
  }
  static mergeObjectSync(status, pairs) {
    const finalObject = {};
    for (const pair of pairs) {
      const { key, value } = pair;
      if (key.status === "aborted")
        return INVALID;
      if (value.status === "aborted")
        return INVALID;
      if (key.status === "dirty")
        status.dirty();
      if (value.status === "dirty")
        status.dirty();
      if (key.value !== "__proto__" && (typeof value.value !== "undefined" || pair.alwaysSet)) {
        finalObject[key.value] = value.value;
      }
    }
    return { status: status.value, value: finalObject };
  }
};
var INVALID = Object.freeze({
  status: "aborted"
});
var DIRTY = (value) => ({ status: "dirty", value });
var OK = (value) => ({ status: "valid", value });
var isAborted = (x) => x.status === "aborted";
var isDirty = (x) => x.status === "dirty";
var isValid = (x) => x.status === "valid";
var isAsync = (x) => typeof Promise !== "undefined" && x instanceof Promise;

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/helpers/errorUtil.js
var errorUtil;
(function(errorUtil2) {
  errorUtil2.errToObj = (message) => typeof message === "string" ? { message } : message || {};
  errorUtil2.toString = (message) => typeof message === "string" ? message : message?.message;
})(errorUtil || (errorUtil = {}));

// ../../node_modules/.pnpm/zod@3.25.76/node_modules/zod/v3/types.js
var ParseInputLazyPath = class {
  constructor(parent, value, path18, key) {
    this._cachedPath = [];
    this.parent = parent;
    this.data = value;
    this._path = path18;
    this._key = key;
  }
  get path() {
    if (!this._cachedPath.length) {
      if (Array.isArray(this._key)) {
        this._cachedPath.push(...this._path, ...this._key);
      } else {
        this._cachedPath.push(...this._path, this._key);
      }
    }
    return this._cachedPath;
  }
};
var handleResult = (ctx, result) => {
  if (isValid(result)) {
    return { success: true, data: result.value };
  } else {
    if (!ctx.common.issues.length) {
      throw new Error("Validation failed but no issues detected.");
    }
    return {
      success: false,
      get error() {
        if (this._error)
          return this._error;
        const error = new ZodError(ctx.common.issues);
        this._error = error;
        return this._error;
      }
    };
  }
};
function processCreateParams(params) {
  if (!params)
    return {};
  const { errorMap: errorMap2, invalid_type_error, required_error, description } = params;
  if (errorMap2 && (invalid_type_error || required_error)) {
    throw new Error(`Can't use "invalid_type_error" or "required_error" in conjunction with custom error map.`);
  }
  if (errorMap2)
    return { errorMap: errorMap2, description };
  const customMap = (iss, ctx) => {
    const { message } = params;
    if (iss.code === "invalid_enum_value") {
      return { message: message ?? ctx.defaultError };
    }
    if (typeof ctx.data === "undefined") {
      return { message: message ?? required_error ?? ctx.defaultError };
    }
    if (iss.code !== "invalid_type")
      return { message: ctx.defaultError };
    return { message: message ?? invalid_type_error ?? ctx.defaultError };
  };
  return { errorMap: customMap, description };
}
var ZodType = class {
  get description() {
    return this._def.description;
  }
  _getType(input) {
    return getParsedType(input.data);
  }
  _getOrReturnCtx(input, ctx) {
    return ctx || {
      common: input.parent.common,
      data: input.data,
      parsedType: getParsedType(input.data),
      schemaErrorMap: this._def.errorMap,
      path: input.path,
      parent: input.parent
    };
  }
  _processInputParams(input) {
    return {
      status: new ParseStatus(),
      ctx: {
        common: input.parent.common,
        data: input.data,
        parsedType: getParsedType(input.data),
        schemaErrorMap: this._def.errorMap,
        path: input.path,
        parent: input.parent
      }
    };
  }
  _parseSync(input) {
    const result = this._parse(input);
    if (isAsync(result)) {
      throw new Error("Synchronous parse encountered promise.");
    }
    return result;
  }
  _parseAsync(input) {
    const result = this._parse(input);
    return Promise.resolve(result);
  }
  parse(data, params) {
    const result = this.safeParse(data, params);
    if (result.success)
      return result.data;
    throw result.error;
  }
  safeParse(data, params) {
    const ctx = {
      common: {
        issues: [],
        async: params?.async ?? false,
        contextualErrorMap: params?.errorMap
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const result = this._parseSync({ data, path: ctx.path, parent: ctx });
    return handleResult(ctx, result);
  }
  "~validate"(data) {
    const ctx = {
      common: {
        issues: [],
        async: !!this["~standard"].async
      },
      path: [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    if (!this["~standard"].async) {
      try {
        const result = this._parseSync({ data, path: [], parent: ctx });
        return isValid(result) ? {
          value: result.value
        } : {
          issues: ctx.common.issues
        };
      } catch (err) {
        if (err?.message?.toLowerCase()?.includes("encountered")) {
          this["~standard"].async = true;
        }
        ctx.common = {
          issues: [],
          async: true
        };
      }
    }
    return this._parseAsync({ data, path: [], parent: ctx }).then((result) => isValid(result) ? {
      value: result.value
    } : {
      issues: ctx.common.issues
    });
  }
  async parseAsync(data, params) {
    const result = await this.safeParseAsync(data, params);
    if (result.success)
      return result.data;
    throw result.error;
  }
  async safeParseAsync(data, params) {
    const ctx = {
      common: {
        issues: [],
        contextualErrorMap: params?.errorMap,
        async: true
      },
      path: params?.path || [],
      schemaErrorMap: this._def.errorMap,
      parent: null,
      data,
      parsedType: getParsedType(data)
    };
    const maybeAsyncResult = this._parse({ data, path: ctx.path, parent: ctx });
    const result = await (isAsync(maybeAsyncResult) ? maybeAsyncResult : Promise.resolve(maybeAsyncResult));
    return handleResult(ctx, result);
  }
  refine(check, message) {
    const getIssueProperties = (val) => {
      if (typeof message === "string" || typeof message === "undefined") {
        return { message };
      } else if (typeof message === "function") {
        return message(val);
      } else {
        return message;
      }
    };
    return this._refinement((val, ctx) => {
      const result = check(val);
      const setError = () => ctx.addIssue({
        code: ZodIssueCode.custom,
        ...getIssueProperties(val)
      });
      if (typeof Promise !== "undefined" && result instanceof Promise) {
        return result.then((data) => {
          if (!data) {
            setError();
            return false;
          } else {
            return true;
          }
        });
      }
      if (!result) {
        setError();
        return false;
      } else {
        return true;
      }
    });
  }
  refinement(check, refinementData) {
    return this._refinement((val, ctx) => {
      if (!check(val)) {
        ctx.addIssue(typeof refinementData === "function" ? refinementData(val, ctx) : refinementData);
        return false;
      } else {
        return true;
      }
    });
  }
  _refinement(refinement) {
    return new ZodEffects({
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "refinement", refinement }
    });
  }
  superRefine(refinement) {
    return this._refinement(refinement);
  }
  constructor(def) {
    this.spa = this.safeParseAsync;
    this._def = def;
    this.parse = this.parse.bind(this);
    this.safeParse = this.safeParse.bind(this);
    this.parseAsync = this.parseAsync.bind(this);
    this.safeParseAsync = this.safeParseAsync.bind(this);
    this.spa = this.spa.bind(this);
    this.refine = this.refine.bind(this);
    this.refinement = this.refinement.bind(this);
    this.superRefine = this.superRefine.bind(this);
    this.optional = this.optional.bind(this);
    this.nullable = this.nullable.bind(this);
    this.nullish = this.nullish.bind(this);
    this.array = this.array.bind(this);
    this.promise = this.promise.bind(this);
    this.or = this.or.bind(this);
    this.and = this.and.bind(this);
    this.transform = this.transform.bind(this);
    this.brand = this.brand.bind(this);
    this.default = this.default.bind(this);
    this.catch = this.catch.bind(this);
    this.describe = this.describe.bind(this);
    this.pipe = this.pipe.bind(this);
    this.readonly = this.readonly.bind(this);
    this.isNullable = this.isNullable.bind(this);
    this.isOptional = this.isOptional.bind(this);
    this["~standard"] = {
      version: 1,
      vendor: "zod",
      validate: (data) => this["~validate"](data)
    };
  }
  optional() {
    return ZodOptional.create(this, this._def);
  }
  nullable() {
    return ZodNullable.create(this, this._def);
  }
  nullish() {
    return this.nullable().optional();
  }
  array() {
    return ZodArray.create(this);
  }
  promise() {
    return ZodPromise.create(this, this._def);
  }
  or(option) {
    return ZodUnion.create([this, option], this._def);
  }
  and(incoming) {
    return ZodIntersection.create(this, incoming, this._def);
  }
  transform(transform) {
    return new ZodEffects({
      ...processCreateParams(this._def),
      schema: this,
      typeName: ZodFirstPartyTypeKind.ZodEffects,
      effect: { type: "transform", transform }
    });
  }
  default(def) {
    const defaultValueFunc = typeof def === "function" ? def : () => def;
    return new ZodDefault({
      ...processCreateParams(this._def),
      innerType: this,
      defaultValue: defaultValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodDefault
    });
  }
  brand() {
    return new ZodBranded({
      typeName: ZodFirstPartyTypeKind.ZodBranded,
      type: this,
      ...processCreateParams(this._def)
    });
  }
  catch(def) {
    const catchValueFunc = typeof def === "function" ? def : () => def;
    return new ZodCatch({
      ...processCreateParams(this._def),
      innerType: this,
      catchValue: catchValueFunc,
      typeName: ZodFirstPartyTypeKind.ZodCatch
    });
  }
  describe(description) {
    const This = this.constructor;
    return new This({
      ...this._def,
      description
    });
  }
  pipe(target) {
    return ZodPipeline.create(this, target);
  }
  readonly() {
    return ZodReadonly.create(this);
  }
  isOptional() {
    return this.safeParse(void 0).success;
  }
  isNullable() {
    return this.safeParse(null).success;
  }
};
var cuidRegex = /^c[^\s-]{8,}$/i;
var cuid2Regex = /^[0-9a-z]+$/;
var ulidRegex = /^[0-9A-HJKMNP-TV-Z]{26}$/i;
var uuidRegex = /^[0-9a-fA-F]{8}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{4}\b-[0-9a-fA-F]{12}$/i;
var nanoidRegex = /^[a-z0-9_-]{21}$/i;
var jwtRegex = /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]*$/;
var durationRegex = /^[-+]?P(?!$)(?:(?:[-+]?\d+Y)|(?:[-+]?\d+[.,]\d+Y$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:(?:[-+]?\d+W)|(?:[-+]?\d+[.,]\d+W$))?(?:(?:[-+]?\d+D)|(?:[-+]?\d+[.,]\d+D$))?(?:T(?=[\d+-])(?:(?:[-+]?\d+H)|(?:[-+]?\d+[.,]\d+H$))?(?:(?:[-+]?\d+M)|(?:[-+]?\d+[.,]\d+M$))?(?:[-+]?\d+(?:[.,]\d+)?S)?)??$/;
var emailRegex = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-\.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9\-]*\.)+[A-Z]{2,}$/i;
var _emojiRegex = `^(\\p{Extended_Pictographic}|\\p{Emoji_Component})+$`;
var emojiRegex;
var ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])$/;
var ipv4CidrRegex = /^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])\/(3[0-2]|[12]?[0-9])$/;
var ipv6Regex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))$/;
var ipv6CidrRegex = /^(([0-9a-fA-F]{1,4}:){7,7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:((:[0-9a-fA-F]{1,4}){1,6})|:((:[0-9a-fA-F]{1,4}){1,7}|:)|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4}){0,1}:){0,1}((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])|([0-9a-fA-F]{1,4}:){1,4}:((25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9])\.){3,3}(25[0-5]|(2[0-4]|1{0,1}[0-9]){0,1}[0-9]))\/(12[0-8]|1[01][0-9]|[1-9]?[0-9])$/;
var base64Regex = /^([0-9a-zA-Z+/]{4})*(([0-9a-zA-Z+/]{2}==)|([0-9a-zA-Z+/]{3}=))?$/;
var base64urlRegex = /^([0-9a-zA-Z-_]{4})*(([0-9a-zA-Z-_]{2}(==)?)|([0-9a-zA-Z-_]{3}(=)?))?$/;
var dateRegexSource = `((\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|(0[469]|11)-(0[1-9]|[12]\\d|30)|(02)-(0[1-9]|1\\d|2[0-8])))`;
var dateRegex = new RegExp(`^${dateRegexSource}$`);
function timeRegexSource(args) {
  let secondsRegexSource = `[0-5]\\d`;
  if (args.precision) {
    secondsRegexSource = `${secondsRegexSource}\\.\\d{${args.precision}}`;
  } else if (args.precision == null) {
    secondsRegexSource = `${secondsRegexSource}(\\.\\d+)?`;
  }
  const secondsQuantifier = args.precision ? "+" : "?";
  return `([01]\\d|2[0-3]):[0-5]\\d(:${secondsRegexSource})${secondsQuantifier}`;
}
function timeRegex(args) {
  return new RegExp(`^${timeRegexSource(args)}$`);
}
function datetimeRegex(args) {
  let regex = `${dateRegexSource}T${timeRegexSource(args)}`;
  const opts = [];
  opts.push(args.local ? `Z?` : `Z`);
  if (args.offset)
    opts.push(`([+-]\\d{2}:?\\d{2})`);
  regex = `${regex}(${opts.join("|")})`;
  return new RegExp(`^${regex}$`);
}
function isValidIP(ip, version) {
  if ((version === "v4" || !version) && ipv4Regex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6Regex.test(ip)) {
    return true;
  }
  return false;
}
function isValidJWT(jwt, alg) {
  if (!jwtRegex.test(jwt))
    return false;
  try {
    const [header] = jwt.split(".");
    if (!header)
      return false;
    const base64 = header.replace(/-/g, "+").replace(/_/g, "/").padEnd(header.length + (4 - header.length % 4) % 4, "=");
    const decoded = JSON.parse(atob(base64));
    if (typeof decoded !== "object" || decoded === null)
      return false;
    if ("typ" in decoded && decoded?.typ !== "JWT")
      return false;
    if (!decoded.alg)
      return false;
    if (alg && decoded.alg !== alg)
      return false;
    return true;
  } catch {
    return false;
  }
}
function isValidCidr(ip, version) {
  if ((version === "v4" || !version) && ipv4CidrRegex.test(ip)) {
    return true;
  }
  if ((version === "v6" || !version) && ipv6CidrRegex.test(ip)) {
    return true;
  }
  return false;
}
var ZodString = class _ZodString extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = String(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.string) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.string,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check of this._def.checks) {
      if (check.kind === "min") {
        if (input.data.length < check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        if (input.data.length > check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check.value,
            type: "string",
            inclusive: true,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "length") {
        const tooBig = input.data.length > check.value;
        const tooSmall = input.data.length < check.value;
        if (tooBig || tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          if (tooBig) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_big,
              maximum: check.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check.message
            });
          } else if (tooSmall) {
            addIssueToContext(ctx, {
              code: ZodIssueCode.too_small,
              minimum: check.value,
              type: "string",
              inclusive: true,
              exact: true,
              message: check.message
            });
          }
          status.dirty();
        }
      } else if (check.kind === "email") {
        if (!emailRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "email",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "emoji") {
        if (!emojiRegex) {
          emojiRegex = new RegExp(_emojiRegex, "u");
        }
        if (!emojiRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "emoji",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "uuid") {
        if (!uuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "uuid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "nanoid") {
        if (!nanoidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "nanoid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "cuid") {
        if (!cuidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "cuid2") {
        if (!cuid2Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cuid2",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "ulid") {
        if (!ulidRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ulid",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "url") {
        try {
          new URL(input.data);
        } catch {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "url",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "regex") {
        check.regex.lastIndex = 0;
        const testResult = check.regex.test(input.data);
        if (!testResult) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "regex",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "trim") {
        input.data = input.data.trim();
      } else if (check.kind === "includes") {
        if (!input.data.includes(check.value, check.position)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { includes: check.value, position: check.position },
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "toLowerCase") {
        input.data = input.data.toLowerCase();
      } else if (check.kind === "toUpperCase") {
        input.data = input.data.toUpperCase();
      } else if (check.kind === "startsWith") {
        if (!input.data.startsWith(check.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { startsWith: check.value },
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "endsWith") {
        if (!input.data.endsWith(check.value)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: { endsWith: check.value },
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "datetime") {
        const regex = datetimeRegex(check);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "datetime",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "date") {
        const regex = dateRegex;
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "date",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "time") {
        const regex = timeRegex(check);
        if (!regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_string,
            validation: "time",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "duration") {
        if (!durationRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "duration",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "ip") {
        if (!isValidIP(input.data, check.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "ip",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "jwt") {
        if (!isValidJWT(input.data, check.alg)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "jwt",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "cidr") {
        if (!isValidCidr(input.data, check.version)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "cidr",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "base64") {
        if (!base64Regex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "base64url") {
        if (!base64urlRegex.test(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            validation: "base64url",
            code: ZodIssueCode.invalid_string,
            message: check.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return { status: status.value, value: input.data };
  }
  _regex(regex, validation, message) {
    return this.refinement((data) => regex.test(data), {
      validation,
      code: ZodIssueCode.invalid_string,
      ...errorUtil.errToObj(message)
    });
  }
  _addCheck(check) {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  email(message) {
    return this._addCheck({ kind: "email", ...errorUtil.errToObj(message) });
  }
  url(message) {
    return this._addCheck({ kind: "url", ...errorUtil.errToObj(message) });
  }
  emoji(message) {
    return this._addCheck({ kind: "emoji", ...errorUtil.errToObj(message) });
  }
  uuid(message) {
    return this._addCheck({ kind: "uuid", ...errorUtil.errToObj(message) });
  }
  nanoid(message) {
    return this._addCheck({ kind: "nanoid", ...errorUtil.errToObj(message) });
  }
  cuid(message) {
    return this._addCheck({ kind: "cuid", ...errorUtil.errToObj(message) });
  }
  cuid2(message) {
    return this._addCheck({ kind: "cuid2", ...errorUtil.errToObj(message) });
  }
  ulid(message) {
    return this._addCheck({ kind: "ulid", ...errorUtil.errToObj(message) });
  }
  base64(message) {
    return this._addCheck({ kind: "base64", ...errorUtil.errToObj(message) });
  }
  base64url(message) {
    return this._addCheck({
      kind: "base64url",
      ...errorUtil.errToObj(message)
    });
  }
  jwt(options) {
    return this._addCheck({ kind: "jwt", ...errorUtil.errToObj(options) });
  }
  ip(options) {
    return this._addCheck({ kind: "ip", ...errorUtil.errToObj(options) });
  }
  cidr(options) {
    return this._addCheck({ kind: "cidr", ...errorUtil.errToObj(options) });
  }
  datetime(options) {
    if (typeof options === "string") {
      return this._addCheck({
        kind: "datetime",
        precision: null,
        offset: false,
        local: false,
        message: options
      });
    }
    return this._addCheck({
      kind: "datetime",
      precision: typeof options?.precision === "undefined" ? null : options?.precision,
      offset: options?.offset ?? false,
      local: options?.local ?? false,
      ...errorUtil.errToObj(options?.message)
    });
  }
  date(message) {
    return this._addCheck({ kind: "date", message });
  }
  time(options) {
    if (typeof options === "string") {
      return this._addCheck({
        kind: "time",
        precision: null,
        message: options
      });
    }
    return this._addCheck({
      kind: "time",
      precision: typeof options?.precision === "undefined" ? null : options?.precision,
      ...errorUtil.errToObj(options?.message)
    });
  }
  duration(message) {
    return this._addCheck({ kind: "duration", ...errorUtil.errToObj(message) });
  }
  regex(regex, message) {
    return this._addCheck({
      kind: "regex",
      regex,
      ...errorUtil.errToObj(message)
    });
  }
  includes(value, options) {
    return this._addCheck({
      kind: "includes",
      value,
      position: options?.position,
      ...errorUtil.errToObj(options?.message)
    });
  }
  startsWith(value, message) {
    return this._addCheck({
      kind: "startsWith",
      value,
      ...errorUtil.errToObj(message)
    });
  }
  endsWith(value, message) {
    return this._addCheck({
      kind: "endsWith",
      value,
      ...errorUtil.errToObj(message)
    });
  }
  min(minLength, message) {
    return this._addCheck({
      kind: "min",
      value: minLength,
      ...errorUtil.errToObj(message)
    });
  }
  max(maxLength, message) {
    return this._addCheck({
      kind: "max",
      value: maxLength,
      ...errorUtil.errToObj(message)
    });
  }
  length(len, message) {
    return this._addCheck({
      kind: "length",
      value: len,
      ...errorUtil.errToObj(message)
    });
  }
  /**
   * Equivalent to `.min(1)`
   */
  nonempty(message) {
    return this.min(1, errorUtil.errToObj(message));
  }
  trim() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "trim" }]
    });
  }
  toLowerCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toLowerCase" }]
    });
  }
  toUpperCase() {
    return new _ZodString({
      ...this._def,
      checks: [...this._def.checks, { kind: "toUpperCase" }]
    });
  }
  get isDatetime() {
    return !!this._def.checks.find((ch) => ch.kind === "datetime");
  }
  get isDate() {
    return !!this._def.checks.find((ch) => ch.kind === "date");
  }
  get isTime() {
    return !!this._def.checks.find((ch) => ch.kind === "time");
  }
  get isDuration() {
    return !!this._def.checks.find((ch) => ch.kind === "duration");
  }
  get isEmail() {
    return !!this._def.checks.find((ch) => ch.kind === "email");
  }
  get isURL() {
    return !!this._def.checks.find((ch) => ch.kind === "url");
  }
  get isEmoji() {
    return !!this._def.checks.find((ch) => ch.kind === "emoji");
  }
  get isUUID() {
    return !!this._def.checks.find((ch) => ch.kind === "uuid");
  }
  get isNANOID() {
    return !!this._def.checks.find((ch) => ch.kind === "nanoid");
  }
  get isCUID() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid");
  }
  get isCUID2() {
    return !!this._def.checks.find((ch) => ch.kind === "cuid2");
  }
  get isULID() {
    return !!this._def.checks.find((ch) => ch.kind === "ulid");
  }
  get isIP() {
    return !!this._def.checks.find((ch) => ch.kind === "ip");
  }
  get isCIDR() {
    return !!this._def.checks.find((ch) => ch.kind === "cidr");
  }
  get isBase64() {
    return !!this._def.checks.find((ch) => ch.kind === "base64");
  }
  get isBase64url() {
    return !!this._def.checks.find((ch) => ch.kind === "base64url");
  }
  get minLength() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxLength() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodString.create = (params) => {
  return new ZodString({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodString,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
function floatSafeRemainder(val, step) {
  const valDecCount = (val.toString().split(".")[1] || "").length;
  const stepDecCount = (step.toString().split(".")[1] || "").length;
  const decCount = valDecCount > stepDecCount ? valDecCount : stepDecCount;
  const valInt = Number.parseInt(val.toFixed(decCount).replace(".", ""));
  const stepInt = Number.parseInt(step.toFixed(decCount).replace(".", ""));
  return valInt % stepInt / 10 ** decCount;
}
var ZodNumber = class _ZodNumber extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
    this.step = this.multipleOf;
  }
  _parse(input) {
    if (this._def.coerce) {
      input.data = Number(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.number) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.number,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check of this._def.checks) {
      if (check.kind === "int") {
        if (!util.isInteger(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.invalid_type,
            expected: "integer",
            received: "float",
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "min") {
        const tooSmall = check.inclusive ? input.data < check.value : input.data <= check.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            minimum: check.value,
            type: "number",
            inclusive: check.inclusive,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        const tooBig = check.inclusive ? input.data > check.value : input.data >= check.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            maximum: check.value,
            type: "number",
            inclusive: check.inclusive,
            exact: false,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "multipleOf") {
        if (floatSafeRemainder(input.data, check.value) !== 0) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check.value,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "finite") {
        if (!Number.isFinite(input.data)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_finite,
            message: check.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return { status: status.value, value: input.data };
  }
  gte(value, message) {
    return this.setLimit("min", value, true, errorUtil.toString(message));
  }
  gt(value, message) {
    return this.setLimit("min", value, false, errorUtil.toString(message));
  }
  lte(value, message) {
    return this.setLimit("max", value, true, errorUtil.toString(message));
  }
  lt(value, message) {
    return this.setLimit("max", value, false, errorUtil.toString(message));
  }
  setLimit(kind, value, inclusive, message) {
    return new _ZodNumber({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message)
        }
      ]
    });
  }
  _addCheck(check) {
    return new _ZodNumber({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  int(message) {
    return this._addCheck({
      kind: "int",
      message: errorUtil.toString(message)
    });
  }
  positive(message) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  negative(message) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  nonpositive(message) {
    return this._addCheck({
      kind: "max",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  nonnegative(message) {
    return this._addCheck({
      kind: "min",
      value: 0,
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  multipleOf(value, message) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message)
    });
  }
  finite(message) {
    return this._addCheck({
      kind: "finite",
      message: errorUtil.toString(message)
    });
  }
  safe(message) {
    return this._addCheck({
      kind: "min",
      inclusive: true,
      value: Number.MIN_SAFE_INTEGER,
      message: errorUtil.toString(message)
    })._addCheck({
      kind: "max",
      inclusive: true,
      value: Number.MAX_SAFE_INTEGER,
      message: errorUtil.toString(message)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
  get isInt() {
    return !!this._def.checks.find((ch) => ch.kind === "int" || ch.kind === "multipleOf" && util.isInteger(ch.value));
  }
  get isFinite() {
    let max = null;
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "finite" || ch.kind === "int" || ch.kind === "multipleOf") {
        return true;
      } else if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      } else if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return Number.isFinite(min) && Number.isFinite(max);
  }
};
ZodNumber.create = (params) => {
  return new ZodNumber({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodNumber,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodBigInt = class _ZodBigInt extends ZodType {
  constructor() {
    super(...arguments);
    this.min = this.gte;
    this.max = this.lte;
  }
  _parse(input) {
    if (this._def.coerce) {
      try {
        input.data = BigInt(input.data);
      } catch {
        return this._getInvalidInput(input);
      }
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.bigint) {
      return this._getInvalidInput(input);
    }
    let ctx = void 0;
    const status = new ParseStatus();
    for (const check of this._def.checks) {
      if (check.kind === "min") {
        const tooSmall = check.inclusive ? input.data < check.value : input.data <= check.value;
        if (tooSmall) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            type: "bigint",
            minimum: check.value,
            inclusive: check.inclusive,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        const tooBig = check.inclusive ? input.data > check.value : input.data >= check.value;
        if (tooBig) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            type: "bigint",
            maximum: check.value,
            inclusive: check.inclusive,
            message: check.message
          });
          status.dirty();
        }
      } else if (check.kind === "multipleOf") {
        if (input.data % check.value !== BigInt(0)) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.not_multiple_of,
            multipleOf: check.value,
            message: check.message
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return { status: status.value, value: input.data };
  }
  _getInvalidInput(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.bigint,
      received: ctx.parsedType
    });
    return INVALID;
  }
  gte(value, message) {
    return this.setLimit("min", value, true, errorUtil.toString(message));
  }
  gt(value, message) {
    return this.setLimit("min", value, false, errorUtil.toString(message));
  }
  lte(value, message) {
    return this.setLimit("max", value, true, errorUtil.toString(message));
  }
  lt(value, message) {
    return this.setLimit("max", value, false, errorUtil.toString(message));
  }
  setLimit(kind, value, inclusive, message) {
    return new _ZodBigInt({
      ...this._def,
      checks: [
        ...this._def.checks,
        {
          kind,
          value,
          inclusive,
          message: errorUtil.toString(message)
        }
      ]
    });
  }
  _addCheck(check) {
    return new _ZodBigInt({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  positive(message) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  negative(message) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: false,
      message: errorUtil.toString(message)
    });
  }
  nonpositive(message) {
    return this._addCheck({
      kind: "max",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  nonnegative(message) {
    return this._addCheck({
      kind: "min",
      value: BigInt(0),
      inclusive: true,
      message: errorUtil.toString(message)
    });
  }
  multipleOf(value, message) {
    return this._addCheck({
      kind: "multipleOf",
      value,
      message: errorUtil.toString(message)
    });
  }
  get minValue() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min;
  }
  get maxValue() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max;
  }
};
ZodBigInt.create = (params) => {
  return new ZodBigInt({
    checks: [],
    typeName: ZodFirstPartyTypeKind.ZodBigInt,
    coerce: params?.coerce ?? false,
    ...processCreateParams(params)
  });
};
var ZodBoolean = class extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = Boolean(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.boolean) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.boolean,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodBoolean.create = (params) => {
  return new ZodBoolean({
    typeName: ZodFirstPartyTypeKind.ZodBoolean,
    coerce: params?.coerce || false,
    ...processCreateParams(params)
  });
};
var ZodDate = class _ZodDate extends ZodType {
  _parse(input) {
    if (this._def.coerce) {
      input.data = new Date(input.data);
    }
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.date) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.date,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    if (Number.isNaN(input.data.getTime())) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_date
      });
      return INVALID;
    }
    const status = new ParseStatus();
    let ctx = void 0;
    for (const check of this._def.checks) {
      if (check.kind === "min") {
        if (input.data.getTime() < check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_small,
            message: check.message,
            inclusive: true,
            exact: false,
            minimum: check.value,
            type: "date"
          });
          status.dirty();
        }
      } else if (check.kind === "max") {
        if (input.data.getTime() > check.value) {
          ctx = this._getOrReturnCtx(input, ctx);
          addIssueToContext(ctx, {
            code: ZodIssueCode.too_big,
            message: check.message,
            inclusive: true,
            exact: false,
            maximum: check.value,
            type: "date"
          });
          status.dirty();
        }
      } else {
        util.assertNever(check);
      }
    }
    return {
      status: status.value,
      value: new Date(input.data.getTime())
    };
  }
  _addCheck(check) {
    return new _ZodDate({
      ...this._def,
      checks: [...this._def.checks, check]
    });
  }
  min(minDate, message) {
    return this._addCheck({
      kind: "min",
      value: minDate.getTime(),
      message: errorUtil.toString(message)
    });
  }
  max(maxDate, message) {
    return this._addCheck({
      kind: "max",
      value: maxDate.getTime(),
      message: errorUtil.toString(message)
    });
  }
  get minDate() {
    let min = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "min") {
        if (min === null || ch.value > min)
          min = ch.value;
      }
    }
    return min != null ? new Date(min) : null;
  }
  get maxDate() {
    let max = null;
    for (const ch of this._def.checks) {
      if (ch.kind === "max") {
        if (max === null || ch.value < max)
          max = ch.value;
      }
    }
    return max != null ? new Date(max) : null;
  }
};
ZodDate.create = (params) => {
  return new ZodDate({
    checks: [],
    coerce: params?.coerce || false,
    typeName: ZodFirstPartyTypeKind.ZodDate,
    ...processCreateParams(params)
  });
};
var ZodSymbol = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.symbol) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.symbol,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodSymbol.create = (params) => {
  return new ZodSymbol({
    typeName: ZodFirstPartyTypeKind.ZodSymbol,
    ...processCreateParams(params)
  });
};
var ZodUndefined = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.undefined,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodUndefined.create = (params) => {
  return new ZodUndefined({
    typeName: ZodFirstPartyTypeKind.ZodUndefined,
    ...processCreateParams(params)
  });
};
var ZodNull = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.null) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.null,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodNull.create = (params) => {
  return new ZodNull({
    typeName: ZodFirstPartyTypeKind.ZodNull,
    ...processCreateParams(params)
  });
};
var ZodAny = class extends ZodType {
  constructor() {
    super(...arguments);
    this._any = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodAny.create = (params) => {
  return new ZodAny({
    typeName: ZodFirstPartyTypeKind.ZodAny,
    ...processCreateParams(params)
  });
};
var ZodUnknown = class extends ZodType {
  constructor() {
    super(...arguments);
    this._unknown = true;
  }
  _parse(input) {
    return OK(input.data);
  }
};
ZodUnknown.create = (params) => {
  return new ZodUnknown({
    typeName: ZodFirstPartyTypeKind.ZodUnknown,
    ...processCreateParams(params)
  });
};
var ZodNever = class extends ZodType {
  _parse(input) {
    const ctx = this._getOrReturnCtx(input);
    addIssueToContext(ctx, {
      code: ZodIssueCode.invalid_type,
      expected: ZodParsedType.never,
      received: ctx.parsedType
    });
    return INVALID;
  }
};
ZodNever.create = (params) => {
  return new ZodNever({
    typeName: ZodFirstPartyTypeKind.ZodNever,
    ...processCreateParams(params)
  });
};
var ZodVoid = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.undefined) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.void,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return OK(input.data);
  }
};
ZodVoid.create = (params) => {
  return new ZodVoid({
    typeName: ZodFirstPartyTypeKind.ZodVoid,
    ...processCreateParams(params)
  });
};
var ZodArray = class _ZodArray extends ZodType {
  _parse(input) {
    const { ctx, status } = this._processInputParams(input);
    const def = this._def;
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (def.exactLength !== null) {
      const tooBig = ctx.data.length > def.exactLength.value;
      const tooSmall = ctx.data.length < def.exactLength.value;
      if (tooBig || tooSmall) {
        addIssueToContext(ctx, {
          code: tooBig ? ZodIssueCode.too_big : ZodIssueCode.too_small,
          minimum: tooSmall ? def.exactLength.value : void 0,
          maximum: tooBig ? def.exactLength.value : void 0,
          type: "array",
          inclusive: true,
          exact: true,
          message: def.exactLength.message
        });
        status.dirty();
      }
    }
    if (def.minLength !== null) {
      if (ctx.data.length < def.minLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.minLength.message
        });
        status.dirty();
      }
    }
    if (def.maxLength !== null) {
      if (ctx.data.length > def.maxLength.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxLength.value,
          type: "array",
          inclusive: true,
          exact: false,
          message: def.maxLength.message
        });
        status.dirty();
      }
    }
    if (ctx.common.async) {
      return Promise.all([...ctx.data].map((item, i) => {
        return def.type._parseAsync(new ParseInputLazyPath(ctx, item, ctx.path, i));
      })).then((result2) => {
        return ParseStatus.mergeArray(status, result2);
      });
    }
    const result = [...ctx.data].map((item, i) => {
      return def.type._parseSync(new ParseInputLazyPath(ctx, item, ctx.path, i));
    });
    return ParseStatus.mergeArray(status, result);
  }
  get element() {
    return this._def.type;
  }
  min(minLength, message) {
    return new _ZodArray({
      ...this._def,
      minLength: { value: minLength, message: errorUtil.toString(message) }
    });
  }
  max(maxLength, message) {
    return new _ZodArray({
      ...this._def,
      maxLength: { value: maxLength, message: errorUtil.toString(message) }
    });
  }
  length(len, message) {
    return new _ZodArray({
      ...this._def,
      exactLength: { value: len, message: errorUtil.toString(message) }
    });
  }
  nonempty(message) {
    return this.min(1, message);
  }
};
ZodArray.create = (schema, params) => {
  return new ZodArray({
    type: schema,
    minLength: null,
    maxLength: null,
    exactLength: null,
    typeName: ZodFirstPartyTypeKind.ZodArray,
    ...processCreateParams(params)
  });
};
function deepPartialify(schema) {
  if (schema instanceof ZodObject) {
    const newShape = {};
    for (const key in schema.shape) {
      const fieldSchema = schema.shape[key];
      newShape[key] = ZodOptional.create(deepPartialify(fieldSchema));
    }
    return new ZodObject({
      ...schema._def,
      shape: () => newShape
    });
  } else if (schema instanceof ZodArray) {
    return new ZodArray({
      ...schema._def,
      type: deepPartialify(schema.element)
    });
  } else if (schema instanceof ZodOptional) {
    return ZodOptional.create(deepPartialify(schema.unwrap()));
  } else if (schema instanceof ZodNullable) {
    return ZodNullable.create(deepPartialify(schema.unwrap()));
  } else if (schema instanceof ZodTuple) {
    return ZodTuple.create(schema.items.map((item) => deepPartialify(item)));
  } else {
    return schema;
  }
}
var ZodObject = class _ZodObject extends ZodType {
  constructor() {
    super(...arguments);
    this._cached = null;
    this.nonstrict = this.passthrough;
    this.augment = this.extend;
  }
  _getCached() {
    if (this._cached !== null)
      return this._cached;
    const shape = this._def.shape();
    const keys = util.objectKeys(shape);
    this._cached = { shape, keys };
    return this._cached;
  }
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.object) {
      const ctx2 = this._getOrReturnCtx(input);
      addIssueToContext(ctx2, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx2.parsedType
      });
      return INVALID;
    }
    const { status, ctx } = this._processInputParams(input);
    const { shape, keys: shapeKeys } = this._getCached();
    const extraKeys = [];
    if (!(this._def.catchall instanceof ZodNever && this._def.unknownKeys === "strip")) {
      for (const key in ctx.data) {
        if (!shapeKeys.includes(key)) {
          extraKeys.push(key);
        }
      }
    }
    const pairs = [];
    for (const key of shapeKeys) {
      const keyValidator = shape[key];
      const value = ctx.data[key];
      pairs.push({
        key: { status: "valid", value: key },
        value: keyValidator._parse(new ParseInputLazyPath(ctx, value, ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (this._def.catchall instanceof ZodNever) {
      const unknownKeys = this._def.unknownKeys;
      if (unknownKeys === "passthrough") {
        for (const key of extraKeys) {
          pairs.push({
            key: { status: "valid", value: key },
            value: { status: "valid", value: ctx.data[key] }
          });
        }
      } else if (unknownKeys === "strict") {
        if (extraKeys.length > 0) {
          addIssueToContext(ctx, {
            code: ZodIssueCode.unrecognized_keys,
            keys: extraKeys
          });
          status.dirty();
        }
      } else if (unknownKeys === "strip") {
      } else {
        throw new Error(`Internal ZodObject error: invalid unknownKeys value.`);
      }
    } else {
      const catchall = this._def.catchall;
      for (const key of extraKeys) {
        const value = ctx.data[key];
        pairs.push({
          key: { status: "valid", value: key },
          value: catchall._parse(
            new ParseInputLazyPath(ctx, value, ctx.path, key)
            //, ctx.child(key), value, getParsedType(value)
          ),
          alwaysSet: key in ctx.data
        });
      }
    }
    if (ctx.common.async) {
      return Promise.resolve().then(async () => {
        const syncPairs = [];
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          syncPairs.push({
            key,
            value,
            alwaysSet: pair.alwaysSet
          });
        }
        return syncPairs;
      }).then((syncPairs) => {
        return ParseStatus.mergeObjectSync(status, syncPairs);
      });
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get shape() {
    return this._def.shape();
  }
  strict(message) {
    errorUtil.errToObj;
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strict",
      ...message !== void 0 ? {
        errorMap: (issue, ctx) => {
          const defaultError = this._def.errorMap?.(issue, ctx).message ?? ctx.defaultError;
          if (issue.code === "unrecognized_keys")
            return {
              message: errorUtil.errToObj(message).message ?? defaultError
            };
          return {
            message: defaultError
          };
        }
      } : {}
    });
  }
  strip() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "strip"
    });
  }
  passthrough() {
    return new _ZodObject({
      ...this._def,
      unknownKeys: "passthrough"
    });
  }
  // const AugmentFactory =
  //   <Def extends ZodObjectDef>(def: Def) =>
  //   <Augmentation extends ZodRawShape>(
  //     augmentation: Augmentation
  //   ): ZodObject<
  //     extendShape<ReturnType<Def["shape"]>, Augmentation>,
  //     Def["unknownKeys"],
  //     Def["catchall"]
  //   > => {
  //     return new ZodObject({
  //       ...def,
  //       shape: () => ({
  //         ...def.shape(),
  //         ...augmentation,
  //       }),
  //     }) as any;
  //   };
  extend(augmentation) {
    return new _ZodObject({
      ...this._def,
      shape: () => ({
        ...this._def.shape(),
        ...augmentation
      })
    });
  }
  /**
   * Prior to zod@1.0.12 there was a bug in the
   * inferred type of merged objects. Please
   * upgrade if you are experiencing issues.
   */
  merge(merging) {
    const merged = new _ZodObject({
      unknownKeys: merging._def.unknownKeys,
      catchall: merging._def.catchall,
      shape: () => ({
        ...this._def.shape(),
        ...merging._def.shape()
      }),
      typeName: ZodFirstPartyTypeKind.ZodObject
    });
    return merged;
  }
  // merge<
  //   Incoming extends AnyZodObject,
  //   Augmentation extends Incoming["shape"],
  //   NewOutput extends {
  //     [k in keyof Augmentation | keyof Output]: k extends keyof Augmentation
  //       ? Augmentation[k]["_output"]
  //       : k extends keyof Output
  //       ? Output[k]
  //       : never;
  //   },
  //   NewInput extends {
  //     [k in keyof Augmentation | keyof Input]: k extends keyof Augmentation
  //       ? Augmentation[k]["_input"]
  //       : k extends keyof Input
  //       ? Input[k]
  //       : never;
  //   }
  // >(
  //   merging: Incoming
  // ): ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"],
  //   NewOutput,
  //   NewInput
  // > {
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  setKey(key, schema) {
    return this.augment({ [key]: schema });
  }
  // merge<Incoming extends AnyZodObject>(
  //   merging: Incoming
  // ): //ZodObject<T & Incoming["_shape"], UnknownKeys, Catchall> = (merging) => {
  // ZodObject<
  //   extendShape<T, ReturnType<Incoming["_def"]["shape"]>>,
  //   Incoming["_def"]["unknownKeys"],
  //   Incoming["_def"]["catchall"]
  // > {
  //   // const mergedShape = objectUtil.mergeShapes(
  //   //   this._def.shape(),
  //   //   merging._def.shape()
  //   // );
  //   const merged: any = new ZodObject({
  //     unknownKeys: merging._def.unknownKeys,
  //     catchall: merging._def.catchall,
  //     shape: () =>
  //       objectUtil.mergeShapes(this._def.shape(), merging._def.shape()),
  //     typeName: ZodFirstPartyTypeKind.ZodObject,
  //   }) as any;
  //   return merged;
  // }
  catchall(index) {
    return new _ZodObject({
      ...this._def,
      catchall: index
    });
  }
  pick(mask) {
    const shape = {};
    for (const key of util.objectKeys(mask)) {
      if (mask[key] && this.shape[key]) {
        shape[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape
    });
  }
  omit(mask) {
    const shape = {};
    for (const key of util.objectKeys(this.shape)) {
      if (!mask[key]) {
        shape[key] = this.shape[key];
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => shape
    });
  }
  /**
   * @deprecated
   */
  deepPartial() {
    return deepPartialify(this);
  }
  partial(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      const fieldSchema = this.shape[key];
      if (mask && !mask[key]) {
        newShape[key] = fieldSchema;
      } else {
        newShape[key] = fieldSchema.optional();
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  required(mask) {
    const newShape = {};
    for (const key of util.objectKeys(this.shape)) {
      if (mask && !mask[key]) {
        newShape[key] = this.shape[key];
      } else {
        const fieldSchema = this.shape[key];
        let newField = fieldSchema;
        while (newField instanceof ZodOptional) {
          newField = newField._def.innerType;
        }
        newShape[key] = newField;
      }
    }
    return new _ZodObject({
      ...this._def,
      shape: () => newShape
    });
  }
  keyof() {
    return createZodEnum(util.objectKeys(this.shape));
  }
};
ZodObject.create = (shape, params) => {
  return new ZodObject({
    shape: () => shape,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.strictCreate = (shape, params) => {
  return new ZodObject({
    shape: () => shape,
    unknownKeys: "strict",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
ZodObject.lazycreate = (shape, params) => {
  return new ZodObject({
    shape,
    unknownKeys: "strip",
    catchall: ZodNever.create(),
    typeName: ZodFirstPartyTypeKind.ZodObject,
    ...processCreateParams(params)
  });
};
var ZodUnion = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const options = this._def.options;
    function handleResults(results) {
      for (const result of results) {
        if (result.result.status === "valid") {
          return result.result;
        }
      }
      for (const result of results) {
        if (result.result.status === "dirty") {
          ctx.common.issues.push(...result.ctx.common.issues);
          return result.result;
        }
      }
      const unionErrors = results.map((result) => new ZodError(result.ctx.common.issues));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return Promise.all(options.map(async (option) => {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        return {
          result: await option._parseAsync({
            data: ctx.data,
            path: ctx.path,
            parent: childCtx
          }),
          ctx: childCtx
        };
      })).then(handleResults);
    } else {
      let dirty = void 0;
      const issues = [];
      for (const option of options) {
        const childCtx = {
          ...ctx,
          common: {
            ...ctx.common,
            issues: []
          },
          parent: null
        };
        const result = option._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: childCtx
        });
        if (result.status === "valid") {
          return result;
        } else if (result.status === "dirty" && !dirty) {
          dirty = { result, ctx: childCtx };
        }
        if (childCtx.common.issues.length) {
          issues.push(childCtx.common.issues);
        }
      }
      if (dirty) {
        ctx.common.issues.push(...dirty.ctx.common.issues);
        return dirty.result;
      }
      const unionErrors = issues.map((issues2) => new ZodError(issues2));
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union,
        unionErrors
      });
      return INVALID;
    }
  }
  get options() {
    return this._def.options;
  }
};
ZodUnion.create = (types, params) => {
  return new ZodUnion({
    options: types,
    typeName: ZodFirstPartyTypeKind.ZodUnion,
    ...processCreateParams(params)
  });
};
var getDiscriminator = (type) => {
  if (type instanceof ZodLazy) {
    return getDiscriminator(type.schema);
  } else if (type instanceof ZodEffects) {
    return getDiscriminator(type.innerType());
  } else if (type instanceof ZodLiteral) {
    return [type.value];
  } else if (type instanceof ZodEnum) {
    return type.options;
  } else if (type instanceof ZodNativeEnum) {
    return util.objectValues(type.enum);
  } else if (type instanceof ZodDefault) {
    return getDiscriminator(type._def.innerType);
  } else if (type instanceof ZodUndefined) {
    return [void 0];
  } else if (type instanceof ZodNull) {
    return [null];
  } else if (type instanceof ZodOptional) {
    return [void 0, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodNullable) {
    return [null, ...getDiscriminator(type.unwrap())];
  } else if (type instanceof ZodBranded) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodReadonly) {
    return getDiscriminator(type.unwrap());
  } else if (type instanceof ZodCatch) {
    return getDiscriminator(type._def.innerType);
  } else {
    return [];
  }
};
var ZodDiscriminatedUnion = class _ZodDiscriminatedUnion extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const discriminator = this.discriminator;
    const discriminatorValue = ctx.data[discriminator];
    const option = this.optionsMap.get(discriminatorValue);
    if (!option) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_union_discriminator,
        options: Array.from(this.optionsMap.keys()),
        path: [discriminator]
      });
      return INVALID;
    }
    if (ctx.common.async) {
      return option._parseAsync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    } else {
      return option._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
    }
  }
  get discriminator() {
    return this._def.discriminator;
  }
  get options() {
    return this._def.options;
  }
  get optionsMap() {
    return this._def.optionsMap;
  }
  /**
   * The constructor of the discriminated union schema. Its behaviour is very similar to that of the normal z.union() constructor.
   * However, it only allows a union of objects, all of which need to share a discriminator property. This property must
   * have a different value for each object in the union.
   * @param discriminator the name of the discriminator property
   * @param types an array of object schemas
   * @param params
   */
  static create(discriminator, options, params) {
    const optionsMap = /* @__PURE__ */ new Map();
    for (const type of options) {
      const discriminatorValues = getDiscriminator(type.shape[discriminator]);
      if (!discriminatorValues.length) {
        throw new Error(`A discriminator value for key \`${discriminator}\` could not be extracted from all schema options`);
      }
      for (const value of discriminatorValues) {
        if (optionsMap.has(value)) {
          throw new Error(`Discriminator property ${String(discriminator)} has duplicate value ${String(value)}`);
        }
        optionsMap.set(value, type);
      }
    }
    return new _ZodDiscriminatedUnion({
      typeName: ZodFirstPartyTypeKind.ZodDiscriminatedUnion,
      discriminator,
      options,
      optionsMap,
      ...processCreateParams(params)
    });
  }
};
function mergeValues(a, b) {
  const aType = getParsedType(a);
  const bType = getParsedType(b);
  if (a === b) {
    return { valid: true, data: a };
  } else if (aType === ZodParsedType.object && bType === ZodParsedType.object) {
    const bKeys = util.objectKeys(b);
    const sharedKeys = util.objectKeys(a).filter((key) => bKeys.indexOf(key) !== -1);
    const newObj = { ...a, ...b };
    for (const key of sharedKeys) {
      const sharedValue = mergeValues(a[key], b[key]);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newObj[key] = sharedValue.data;
    }
    return { valid: true, data: newObj };
  } else if (aType === ZodParsedType.array && bType === ZodParsedType.array) {
    if (a.length !== b.length) {
      return { valid: false };
    }
    const newArray = [];
    for (let index = 0; index < a.length; index++) {
      const itemA = a[index];
      const itemB = b[index];
      const sharedValue = mergeValues(itemA, itemB);
      if (!sharedValue.valid) {
        return { valid: false };
      }
      newArray.push(sharedValue.data);
    }
    return { valid: true, data: newArray };
  } else if (aType === ZodParsedType.date && bType === ZodParsedType.date && +a === +b) {
    return { valid: true, data: a };
  } else {
    return { valid: false };
  }
}
var ZodIntersection = class extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const handleParsed = (parsedLeft, parsedRight) => {
      if (isAborted(parsedLeft) || isAborted(parsedRight)) {
        return INVALID;
      }
      const merged = mergeValues(parsedLeft.value, parsedRight.value);
      if (!merged.valid) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.invalid_intersection_types
        });
        return INVALID;
      }
      if (isDirty(parsedLeft) || isDirty(parsedRight)) {
        status.dirty();
      }
      return { status: status.value, value: merged.data };
    };
    if (ctx.common.async) {
      return Promise.all([
        this._def.left._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        }),
        this._def.right._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        })
      ]).then(([left, right]) => handleParsed(left, right));
    } else {
      return handleParsed(this._def.left._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }), this._def.right._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      }));
    }
  }
};
ZodIntersection.create = (left, right, params) => {
  return new ZodIntersection({
    left,
    right,
    typeName: ZodFirstPartyTypeKind.ZodIntersection,
    ...processCreateParams(params)
  });
};
var ZodTuple = class _ZodTuple extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.array) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.array,
        received: ctx.parsedType
      });
      return INVALID;
    }
    if (ctx.data.length < this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_small,
        minimum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      return INVALID;
    }
    const rest = this._def.rest;
    if (!rest && ctx.data.length > this._def.items.length) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.too_big,
        maximum: this._def.items.length,
        inclusive: true,
        exact: false,
        type: "array"
      });
      status.dirty();
    }
    const items = [...ctx.data].map((item, itemIndex) => {
      const schema = this._def.items[itemIndex] || this._def.rest;
      if (!schema)
        return null;
      return schema._parse(new ParseInputLazyPath(ctx, item, ctx.path, itemIndex));
    }).filter((x) => !!x);
    if (ctx.common.async) {
      return Promise.all(items).then((results) => {
        return ParseStatus.mergeArray(status, results);
      });
    } else {
      return ParseStatus.mergeArray(status, items);
    }
  }
  get items() {
    return this._def.items;
  }
  rest(rest) {
    return new _ZodTuple({
      ...this._def,
      rest
    });
  }
};
ZodTuple.create = (schemas, params) => {
  if (!Array.isArray(schemas)) {
    throw new Error("You must pass an array of schemas to z.tuple([ ... ])");
  }
  return new ZodTuple({
    items: schemas,
    typeName: ZodFirstPartyTypeKind.ZodTuple,
    rest: null,
    ...processCreateParams(params)
  });
};
var ZodRecord = class _ZodRecord extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.object) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.object,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const pairs = [];
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    for (const key in ctx.data) {
      pairs.push({
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, key)),
        value: valueType._parse(new ParseInputLazyPath(ctx, ctx.data[key], ctx.path, key)),
        alwaysSet: key in ctx.data
      });
    }
    if (ctx.common.async) {
      return ParseStatus.mergeObjectAsync(status, pairs);
    } else {
      return ParseStatus.mergeObjectSync(status, pairs);
    }
  }
  get element() {
    return this._def.valueType;
  }
  static create(first, second, third) {
    if (second instanceof ZodType) {
      return new _ZodRecord({
        keyType: first,
        valueType: second,
        typeName: ZodFirstPartyTypeKind.ZodRecord,
        ...processCreateParams(third)
      });
    }
    return new _ZodRecord({
      keyType: ZodString.create(),
      valueType: first,
      typeName: ZodFirstPartyTypeKind.ZodRecord,
      ...processCreateParams(second)
    });
  }
};
var ZodMap = class extends ZodType {
  get keySchema() {
    return this._def.keyType;
  }
  get valueSchema() {
    return this._def.valueType;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.map) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.map,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const keyType = this._def.keyType;
    const valueType = this._def.valueType;
    const pairs = [...ctx.data.entries()].map(([key, value], index) => {
      return {
        key: keyType._parse(new ParseInputLazyPath(ctx, key, ctx.path, [index, "key"])),
        value: valueType._parse(new ParseInputLazyPath(ctx, value, ctx.path, [index, "value"]))
      };
    });
    if (ctx.common.async) {
      const finalMap = /* @__PURE__ */ new Map();
      return Promise.resolve().then(async () => {
        for (const pair of pairs) {
          const key = await pair.key;
          const value = await pair.value;
          if (key.status === "aborted" || value.status === "aborted") {
            return INVALID;
          }
          if (key.status === "dirty" || value.status === "dirty") {
            status.dirty();
          }
          finalMap.set(key.value, value.value);
        }
        return { status: status.value, value: finalMap };
      });
    } else {
      const finalMap = /* @__PURE__ */ new Map();
      for (const pair of pairs) {
        const key = pair.key;
        const value = pair.value;
        if (key.status === "aborted" || value.status === "aborted") {
          return INVALID;
        }
        if (key.status === "dirty" || value.status === "dirty") {
          status.dirty();
        }
        finalMap.set(key.value, value.value);
      }
      return { status: status.value, value: finalMap };
    }
  }
};
ZodMap.create = (keyType, valueType, params) => {
  return new ZodMap({
    valueType,
    keyType,
    typeName: ZodFirstPartyTypeKind.ZodMap,
    ...processCreateParams(params)
  });
};
var ZodSet = class _ZodSet extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.set) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.set,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const def = this._def;
    if (def.minSize !== null) {
      if (ctx.data.size < def.minSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_small,
          minimum: def.minSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.minSize.message
        });
        status.dirty();
      }
    }
    if (def.maxSize !== null) {
      if (ctx.data.size > def.maxSize.value) {
        addIssueToContext(ctx, {
          code: ZodIssueCode.too_big,
          maximum: def.maxSize.value,
          type: "set",
          inclusive: true,
          exact: false,
          message: def.maxSize.message
        });
        status.dirty();
      }
    }
    const valueType = this._def.valueType;
    function finalizeSet(elements2) {
      const parsedSet = /* @__PURE__ */ new Set();
      for (const element of elements2) {
        if (element.status === "aborted")
          return INVALID;
        if (element.status === "dirty")
          status.dirty();
        parsedSet.add(element.value);
      }
      return { status: status.value, value: parsedSet };
    }
    const elements = [...ctx.data.values()].map((item, i) => valueType._parse(new ParseInputLazyPath(ctx, item, ctx.path, i)));
    if (ctx.common.async) {
      return Promise.all(elements).then((elements2) => finalizeSet(elements2));
    } else {
      return finalizeSet(elements);
    }
  }
  min(minSize, message) {
    return new _ZodSet({
      ...this._def,
      minSize: { value: minSize, message: errorUtil.toString(message) }
    });
  }
  max(maxSize, message) {
    return new _ZodSet({
      ...this._def,
      maxSize: { value: maxSize, message: errorUtil.toString(message) }
    });
  }
  size(size, message) {
    return this.min(size, message).max(size, message);
  }
  nonempty(message) {
    return this.min(1, message);
  }
};
ZodSet.create = (valueType, params) => {
  return new ZodSet({
    valueType,
    minSize: null,
    maxSize: null,
    typeName: ZodFirstPartyTypeKind.ZodSet,
    ...processCreateParams(params)
  });
};
var ZodFunction = class _ZodFunction extends ZodType {
  constructor() {
    super(...arguments);
    this.validate = this.implement;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.function) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.function,
        received: ctx.parsedType
      });
      return INVALID;
    }
    function makeArgsIssue(args, error) {
      return makeIssue({
        data: args,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_arguments,
          argumentsError: error
        }
      });
    }
    function makeReturnsIssue(returns, error) {
      return makeIssue({
        data: returns,
        path: ctx.path,
        errorMaps: [ctx.common.contextualErrorMap, ctx.schemaErrorMap, getErrorMap(), en_default].filter((x) => !!x),
        issueData: {
          code: ZodIssueCode.invalid_return_type,
          returnTypeError: error
        }
      });
    }
    const params = { errorMap: ctx.common.contextualErrorMap };
    const fn = ctx.data;
    if (this._def.returns instanceof ZodPromise) {
      const me = this;
      return OK(async function(...args) {
        const error = new ZodError([]);
        const parsedArgs = await me._def.args.parseAsync(args, params).catch((e) => {
          error.addIssue(makeArgsIssue(args, e));
          throw error;
        });
        const result = await Reflect.apply(fn, this, parsedArgs);
        const parsedReturns = await me._def.returns._def.type.parseAsync(result, params).catch((e) => {
          error.addIssue(makeReturnsIssue(result, e));
          throw error;
        });
        return parsedReturns;
      });
    } else {
      const me = this;
      return OK(function(...args) {
        const parsedArgs = me._def.args.safeParse(args, params);
        if (!parsedArgs.success) {
          throw new ZodError([makeArgsIssue(args, parsedArgs.error)]);
        }
        const result = Reflect.apply(fn, this, parsedArgs.data);
        const parsedReturns = me._def.returns.safeParse(result, params);
        if (!parsedReturns.success) {
          throw new ZodError([makeReturnsIssue(result, parsedReturns.error)]);
        }
        return parsedReturns.data;
      });
    }
  }
  parameters() {
    return this._def.args;
  }
  returnType() {
    return this._def.returns;
  }
  args(...items) {
    return new _ZodFunction({
      ...this._def,
      args: ZodTuple.create(items).rest(ZodUnknown.create())
    });
  }
  returns(returnType) {
    return new _ZodFunction({
      ...this._def,
      returns: returnType
    });
  }
  implement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  strictImplement(func) {
    const validatedFunc = this.parse(func);
    return validatedFunc;
  }
  static create(args, returns, params) {
    return new _ZodFunction({
      args: args ? args : ZodTuple.create([]).rest(ZodUnknown.create()),
      returns: returns || ZodUnknown.create(),
      typeName: ZodFirstPartyTypeKind.ZodFunction,
      ...processCreateParams(params)
    });
  }
};
var ZodLazy = class extends ZodType {
  get schema() {
    return this._def.getter();
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const lazySchema = this._def.getter();
    return lazySchema._parse({ data: ctx.data, path: ctx.path, parent: ctx });
  }
};
ZodLazy.create = (getter, params) => {
  return new ZodLazy({
    getter,
    typeName: ZodFirstPartyTypeKind.ZodLazy,
    ...processCreateParams(params)
  });
};
var ZodLiteral = class extends ZodType {
  _parse(input) {
    if (input.data !== this._def.value) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_literal,
        expected: this._def.value
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
  get value() {
    return this._def.value;
  }
};
ZodLiteral.create = (value, params) => {
  return new ZodLiteral({
    value,
    typeName: ZodFirstPartyTypeKind.ZodLiteral,
    ...processCreateParams(params)
  });
};
function createZodEnum(values, params) {
  return new ZodEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodEnum,
    ...processCreateParams(params)
  });
}
var ZodEnum = class _ZodEnum extends ZodType {
  _parse(input) {
    if (typeof input.data !== "string") {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(this._def.values);
    }
    if (!this._cache.has(input.data)) {
      const ctx = this._getOrReturnCtx(input);
      const expectedValues = this._def.values;
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get options() {
    return this._def.values;
  }
  get enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Values() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  get Enum() {
    const enumValues = {};
    for (const val of this._def.values) {
      enumValues[val] = val;
    }
    return enumValues;
  }
  extract(values, newDef = this._def) {
    return _ZodEnum.create(values, {
      ...this._def,
      ...newDef
    });
  }
  exclude(values, newDef = this._def) {
    return _ZodEnum.create(this.options.filter((opt) => !values.includes(opt)), {
      ...this._def,
      ...newDef
    });
  }
};
ZodEnum.create = createZodEnum;
var ZodNativeEnum = class extends ZodType {
  _parse(input) {
    const nativeEnumValues = util.getValidEnumValues(this._def.values);
    const ctx = this._getOrReturnCtx(input);
    if (ctx.parsedType !== ZodParsedType.string && ctx.parsedType !== ZodParsedType.number) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        expected: util.joinValues(expectedValues),
        received: ctx.parsedType,
        code: ZodIssueCode.invalid_type
      });
      return INVALID;
    }
    if (!this._cache) {
      this._cache = new Set(util.getValidEnumValues(this._def.values));
    }
    if (!this._cache.has(input.data)) {
      const expectedValues = util.objectValues(nativeEnumValues);
      addIssueToContext(ctx, {
        received: ctx.data,
        code: ZodIssueCode.invalid_enum_value,
        options: expectedValues
      });
      return INVALID;
    }
    return OK(input.data);
  }
  get enum() {
    return this._def.values;
  }
};
ZodNativeEnum.create = (values, params) => {
  return new ZodNativeEnum({
    values,
    typeName: ZodFirstPartyTypeKind.ZodNativeEnum,
    ...processCreateParams(params)
  });
};
var ZodPromise = class extends ZodType {
  unwrap() {
    return this._def.type;
  }
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    if (ctx.parsedType !== ZodParsedType.promise && ctx.common.async === false) {
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.promise,
        received: ctx.parsedType
      });
      return INVALID;
    }
    const promisified = ctx.parsedType === ZodParsedType.promise ? ctx.data : Promise.resolve(ctx.data);
    return OK(promisified.then((data) => {
      return this._def.type.parseAsync(data, {
        path: ctx.path,
        errorMap: ctx.common.contextualErrorMap
      });
    }));
  }
};
ZodPromise.create = (schema, params) => {
  return new ZodPromise({
    type: schema,
    typeName: ZodFirstPartyTypeKind.ZodPromise,
    ...processCreateParams(params)
  });
};
var ZodEffects = class extends ZodType {
  innerType() {
    return this._def.schema;
  }
  sourceType() {
    return this._def.schema._def.typeName === ZodFirstPartyTypeKind.ZodEffects ? this._def.schema.sourceType() : this._def.schema;
  }
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    const effect = this._def.effect || null;
    const checkCtx = {
      addIssue: (arg) => {
        addIssueToContext(ctx, arg);
        if (arg.fatal) {
          status.abort();
        } else {
          status.dirty();
        }
      },
      get path() {
        return ctx.path;
      }
    };
    checkCtx.addIssue = checkCtx.addIssue.bind(checkCtx);
    if (effect.type === "preprocess") {
      const processed = effect.transform(ctx.data, checkCtx);
      if (ctx.common.async) {
        return Promise.resolve(processed).then(async (processed2) => {
          if (status.value === "aborted")
            return INVALID;
          const result = await this._def.schema._parseAsync({
            data: processed2,
            path: ctx.path,
            parent: ctx
          });
          if (result.status === "aborted")
            return INVALID;
          if (result.status === "dirty")
            return DIRTY(result.value);
          if (status.value === "dirty")
            return DIRTY(result.value);
          return result;
        });
      } else {
        if (status.value === "aborted")
          return INVALID;
        const result = this._def.schema._parseSync({
          data: processed,
          path: ctx.path,
          parent: ctx
        });
        if (result.status === "aborted")
          return INVALID;
        if (result.status === "dirty")
          return DIRTY(result.value);
        if (status.value === "dirty")
          return DIRTY(result.value);
        return result;
      }
    }
    if (effect.type === "refinement") {
      const executeRefinement = (acc) => {
        const result = effect.refinement(acc, checkCtx);
        if (ctx.common.async) {
          return Promise.resolve(result);
        }
        if (result instanceof Promise) {
          throw new Error("Async refinement encountered during synchronous parse operation. Use .parseAsync instead.");
        }
        return acc;
      };
      if (ctx.common.async === false) {
        const inner = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inner.status === "aborted")
          return INVALID;
        if (inner.status === "dirty")
          status.dirty();
        executeRefinement(inner.value);
        return { status: status.value, value: inner.value };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((inner) => {
          if (inner.status === "aborted")
            return INVALID;
          if (inner.status === "dirty")
            status.dirty();
          return executeRefinement(inner.value).then(() => {
            return { status: status.value, value: inner.value };
          });
        });
      }
    }
    if (effect.type === "transform") {
      if (ctx.common.async === false) {
        const base = this._def.schema._parseSync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (!isValid(base))
          return INVALID;
        const result = effect.transform(base.value, checkCtx);
        if (result instanceof Promise) {
          throw new Error(`Asynchronous transform encountered during synchronous parse operation. Use .parseAsync instead.`);
        }
        return { status: status.value, value: result };
      } else {
        return this._def.schema._parseAsync({ data: ctx.data, path: ctx.path, parent: ctx }).then((base) => {
          if (!isValid(base))
            return INVALID;
          return Promise.resolve(effect.transform(base.value, checkCtx)).then((result) => ({
            status: status.value,
            value: result
          }));
        });
      }
    }
    util.assertNever(effect);
  }
};
ZodEffects.create = (schema, effect, params) => {
  return new ZodEffects({
    schema,
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    effect,
    ...processCreateParams(params)
  });
};
ZodEffects.createWithPreprocess = (preprocess, schema, params) => {
  return new ZodEffects({
    schema,
    effect: { type: "preprocess", transform: preprocess },
    typeName: ZodFirstPartyTypeKind.ZodEffects,
    ...processCreateParams(params)
  });
};
var ZodOptional = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.undefined) {
      return OK(void 0);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodOptional.create = (type, params) => {
  return new ZodOptional({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodOptional,
    ...processCreateParams(params)
  });
};
var ZodNullable = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType === ZodParsedType.null) {
      return OK(null);
    }
    return this._def.innerType._parse(input);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodNullable.create = (type, params) => {
  return new ZodNullable({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodNullable,
    ...processCreateParams(params)
  });
};
var ZodDefault = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    let data = ctx.data;
    if (ctx.parsedType === ZodParsedType.undefined) {
      data = this._def.defaultValue();
    }
    return this._def.innerType._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  removeDefault() {
    return this._def.innerType;
  }
};
ZodDefault.create = (type, params) => {
  return new ZodDefault({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodDefault,
    defaultValue: typeof params.default === "function" ? params.default : () => params.default,
    ...processCreateParams(params)
  });
};
var ZodCatch = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const newCtx = {
      ...ctx,
      common: {
        ...ctx.common,
        issues: []
      }
    };
    const result = this._def.innerType._parse({
      data: newCtx.data,
      path: newCtx.path,
      parent: {
        ...newCtx
      }
    });
    if (isAsync(result)) {
      return result.then((result2) => {
        return {
          status: "valid",
          value: result2.status === "valid" ? result2.value : this._def.catchValue({
            get error() {
              return new ZodError(newCtx.common.issues);
            },
            input: newCtx.data
          })
        };
      });
    } else {
      return {
        status: "valid",
        value: result.status === "valid" ? result.value : this._def.catchValue({
          get error() {
            return new ZodError(newCtx.common.issues);
          },
          input: newCtx.data
        })
      };
    }
  }
  removeCatch() {
    return this._def.innerType;
  }
};
ZodCatch.create = (type, params) => {
  return new ZodCatch({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodCatch,
    catchValue: typeof params.catch === "function" ? params.catch : () => params.catch,
    ...processCreateParams(params)
  });
};
var ZodNaN = class extends ZodType {
  _parse(input) {
    const parsedType = this._getType(input);
    if (parsedType !== ZodParsedType.nan) {
      const ctx = this._getOrReturnCtx(input);
      addIssueToContext(ctx, {
        code: ZodIssueCode.invalid_type,
        expected: ZodParsedType.nan,
        received: ctx.parsedType
      });
      return INVALID;
    }
    return { status: "valid", value: input.data };
  }
};
ZodNaN.create = (params) => {
  return new ZodNaN({
    typeName: ZodFirstPartyTypeKind.ZodNaN,
    ...processCreateParams(params)
  });
};
var BRAND = Symbol("zod_brand");
var ZodBranded = class extends ZodType {
  _parse(input) {
    const { ctx } = this._processInputParams(input);
    const data = ctx.data;
    return this._def.type._parse({
      data,
      path: ctx.path,
      parent: ctx
    });
  }
  unwrap() {
    return this._def.type;
  }
};
var ZodPipeline = class _ZodPipeline extends ZodType {
  _parse(input) {
    const { status, ctx } = this._processInputParams(input);
    if (ctx.common.async) {
      const handleAsync = async () => {
        const inResult = await this._def.in._parseAsync({
          data: ctx.data,
          path: ctx.path,
          parent: ctx
        });
        if (inResult.status === "aborted")
          return INVALID;
        if (inResult.status === "dirty") {
          status.dirty();
          return DIRTY(inResult.value);
        } else {
          return this._def.out._parseAsync({
            data: inResult.value,
            path: ctx.path,
            parent: ctx
          });
        }
      };
      return handleAsync();
    } else {
      const inResult = this._def.in._parseSync({
        data: ctx.data,
        path: ctx.path,
        parent: ctx
      });
      if (inResult.status === "aborted")
        return INVALID;
      if (inResult.status === "dirty") {
        status.dirty();
        return {
          status: "dirty",
          value: inResult.value
        };
      } else {
        return this._def.out._parseSync({
          data: inResult.value,
          path: ctx.path,
          parent: ctx
        });
      }
    }
  }
  static create(a, b) {
    return new _ZodPipeline({
      in: a,
      out: b,
      typeName: ZodFirstPartyTypeKind.ZodPipeline
    });
  }
};
var ZodReadonly = class extends ZodType {
  _parse(input) {
    const result = this._def.innerType._parse(input);
    const freeze = (data) => {
      if (isValid(data)) {
        data.value = Object.freeze(data.value);
      }
      return data;
    };
    return isAsync(result) ? result.then((data) => freeze(data)) : freeze(result);
  }
  unwrap() {
    return this._def.innerType;
  }
};
ZodReadonly.create = (type, params) => {
  return new ZodReadonly({
    innerType: type,
    typeName: ZodFirstPartyTypeKind.ZodReadonly,
    ...processCreateParams(params)
  });
};
function cleanParams(params, data) {
  const p = typeof params === "function" ? params(data) : typeof params === "string" ? { message: params } : params;
  const p2 = typeof p === "string" ? { message: p } : p;
  return p2;
}
function custom(check, _params = {}, fatal) {
  if (check)
    return ZodAny.create().superRefine((data, ctx) => {
      const r = check(data);
      if (r instanceof Promise) {
        return r.then((r2) => {
          if (!r2) {
            const params = cleanParams(_params, data);
            const _fatal = params.fatal ?? fatal ?? true;
            ctx.addIssue({ code: "custom", ...params, fatal: _fatal });
          }
        });
      }
      if (!r) {
        const params = cleanParams(_params, data);
        const _fatal = params.fatal ?? fatal ?? true;
        ctx.addIssue({ code: "custom", ...params, fatal: _fatal });
      }
      return;
    });
  return ZodAny.create();
}
var late = {
  object: ZodObject.lazycreate
};
var ZodFirstPartyTypeKind;
(function(ZodFirstPartyTypeKind2) {
  ZodFirstPartyTypeKind2["ZodString"] = "ZodString";
  ZodFirstPartyTypeKind2["ZodNumber"] = "ZodNumber";
  ZodFirstPartyTypeKind2["ZodNaN"] = "ZodNaN";
  ZodFirstPartyTypeKind2["ZodBigInt"] = "ZodBigInt";
  ZodFirstPartyTypeKind2["ZodBoolean"] = "ZodBoolean";
  ZodFirstPartyTypeKind2["ZodDate"] = "ZodDate";
  ZodFirstPartyTypeKind2["ZodSymbol"] = "ZodSymbol";
  ZodFirstPartyTypeKind2["ZodUndefined"] = "ZodUndefined";
  ZodFirstPartyTypeKind2["ZodNull"] = "ZodNull";
  ZodFirstPartyTypeKind2["ZodAny"] = "ZodAny";
  ZodFirstPartyTypeKind2["ZodUnknown"] = "ZodUnknown";
  ZodFirstPartyTypeKind2["ZodNever"] = "ZodNever";
  ZodFirstPartyTypeKind2["ZodVoid"] = "ZodVoid";
  ZodFirstPartyTypeKind2["ZodArray"] = "ZodArray";
  ZodFirstPartyTypeKind2["ZodObject"] = "ZodObject";
  ZodFirstPartyTypeKind2["ZodUnion"] = "ZodUnion";
  ZodFirstPartyTypeKind2["ZodDiscriminatedUnion"] = "ZodDiscriminatedUnion";
  ZodFirstPartyTypeKind2["ZodIntersection"] = "ZodIntersection";
  ZodFirstPartyTypeKind2["ZodTuple"] = "ZodTuple";
  ZodFirstPartyTypeKind2["ZodRecord"] = "ZodRecord";
  ZodFirstPartyTypeKind2["ZodMap"] = "ZodMap";
  ZodFirstPartyTypeKind2["ZodSet"] = "ZodSet";
  ZodFirstPartyTypeKind2["ZodFunction"] = "ZodFunction";
  ZodFirstPartyTypeKind2["ZodLazy"] = "ZodLazy";
  ZodFirstPartyTypeKind2["ZodLiteral"] = "ZodLiteral";
  ZodFirstPartyTypeKind2["ZodEnum"] = "ZodEnum";
  ZodFirstPartyTypeKind2["ZodEffects"] = "ZodEffects";
  ZodFirstPartyTypeKind2["ZodNativeEnum"] = "ZodNativeEnum";
  ZodFirstPartyTypeKind2["ZodOptional"] = "ZodOptional";
  ZodFirstPartyTypeKind2["ZodNullable"] = "ZodNullable";
  ZodFirstPartyTypeKind2["ZodDefault"] = "ZodDefault";
  ZodFirstPartyTypeKind2["ZodCatch"] = "ZodCatch";
  ZodFirstPartyTypeKind2["ZodPromise"] = "ZodPromise";
  ZodFirstPartyTypeKind2["ZodBranded"] = "ZodBranded";
  ZodFirstPartyTypeKind2["ZodPipeline"] = "ZodPipeline";
  ZodFirstPartyTypeKind2["ZodReadonly"] = "ZodReadonly";
})(ZodFirstPartyTypeKind || (ZodFirstPartyTypeKind = {}));
var instanceOfType = (cls, params = {
  message: `Input not instance of ${cls.name}`
}) => custom((data) => data instanceof cls, params);
var stringType = ZodString.create;
var numberType = ZodNumber.create;
var nanType = ZodNaN.create;
var bigIntType = ZodBigInt.create;
var booleanType = ZodBoolean.create;
var dateType = ZodDate.create;
var symbolType = ZodSymbol.create;
var undefinedType = ZodUndefined.create;
var nullType = ZodNull.create;
var anyType = ZodAny.create;
var unknownType = ZodUnknown.create;
var neverType = ZodNever.create;
var voidType = ZodVoid.create;
var arrayType = ZodArray.create;
var objectType = ZodObject.create;
var strictObjectType = ZodObject.strictCreate;
var unionType = ZodUnion.create;
var discriminatedUnionType = ZodDiscriminatedUnion.create;
var intersectionType = ZodIntersection.create;
var tupleType = ZodTuple.create;
var recordType = ZodRecord.create;
var mapType = ZodMap.create;
var setType = ZodSet.create;
var functionType = ZodFunction.create;
var lazyType = ZodLazy.create;
var literalType = ZodLiteral.create;
var enumType = ZodEnum.create;
var nativeEnumType = ZodNativeEnum.create;
var promiseType = ZodPromise.create;
var effectsType = ZodEffects.create;
var optionalType = ZodOptional.create;
var nullableType = ZodNullable.create;
var preprocessType = ZodEffects.createWithPreprocess;
var pipelineType = ZodPipeline.create;
var ostring = () => stringType().optional();
var onumber = () => numberType().optional();
var oboolean = () => booleanType().optional();
var coerce = {
  string: ((arg) => ZodString.create({ ...arg, coerce: true })),
  number: ((arg) => ZodNumber.create({ ...arg, coerce: true })),
  boolean: ((arg) => ZodBoolean.create({
    ...arg,
    coerce: true
  })),
  bigint: ((arg) => ZodBigInt.create({ ...arg, coerce: true })),
  date: ((arg) => ZodDate.create({ ...arg, coerce: true }))
};
var NEVER = INVALID;

// ../core/dist/schemas.js
function strictObject(shape) {
  return external_exports.object(shape).strict();
}
var UuidV4Schema = external_exports.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i, "Invalid UUID format");
var Hex64Schema = external_exports.string().regex(/^[0-9a-f]{64}$/, "Expected lowercase 64-char SHA-256/HMAC hex digest");
var BucketIdSchema = external_exports.string().regex(/^[a-z0-9][a-z0-9._-]{1,47}$/, "Bucket ID must be a normalized identifier (2-48 lowercase alphanumeric/._- chars)");
var DayKeyUtcSchema = external_exports.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected UTC YYYY-MM-DD day key");
var E2eeCipherBlobSchema = external_exports.string().regex(/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/, "Invalid AES-256-GCM v1 E2EE blob format");
var OwnerSealedBlobSchema = external_exports.string().max(32768).regex(/^s1\.[A-Za-z0-9_-]{40,220}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/, "Invalid s1 owner-sealed ECDH+AES-256-GCM envelope format");
var QuotaAlertTierIdSchema = external_exports.enum([
  "L1_ABUNDANT",
  "L2_STEADY",
  "L3_NOTICE",
  "L4_WARNING",
  "L5_CRITICAL",
  "L6_LOCKED"
]);
var PpmIntSchema = external_exports.number().int().min(0).max(1e6);
var ExtendedPpmIntSchema = external_exports.number().int().min(0).max(2e6);
var NonNegativeSafeIntSchema = external_exports.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
var PricingStatusSchema = external_exports.enum(["priced", "provisional_priced"]);
var WorkloadKindSchema = external_exports.enum([
  "interactive",
  "heavy_goal",
  "heavy_swarm"
]);
var AccessPolicySchema = external_exports.enum(["authorized", "restricted"]);
var PrivacyModeSchema = external_exports.enum([
  "e2ee_strict",
  "pseudonymous_standard"
]);
var UiLocaleSchema = external_exports.enum(["zh-CN", "en"]).default("zh-CN");
var AccountRuntimeModeSchema = external_exports.enum([
  "local_only",
  "signed_out",
  "personal_bypass",
  "authorized_family",
  "restricted_family"
]);
var E2eeRecordTypeSchema = external_exports.enum([
  "member_profile",
  "device_label",
  "event_detail",
  "rollup_detail",
  "lease_hint",
  "grant_note",
  "chat_room_name",
  "chat_msg",
  "owner_model_summary",
  "chat_room_key",
  "family_ledger",
  "family_covenant"
]);
var QuotaBucketSampleItemSchema = strictObject({
  bucketId: BucketIdSchema,
  remainingPpm: PpmIntSchema,
  resetAtMs: NonNegativeSafeIntSchema.nullable()
});
var QuotaSampleEnvelopeSchema = strictObject({
  sampledAtMinuteMs: NonNegativeSafeIntSchema,
  buckets: external_exports.array(QuotaBucketSampleItemSchema).max(32)
});
var LeaseActionSchema = strictObject({
  op: external_exports.enum(["none", "acquire", "renew", "release"]),
  leaseId: UuidV4Schema.optional(),
  bucketId: BucketIdSchema.optional(),
  workloadKind: WorkloadKindSchema.optional(),
  estBurnPpmPerMin: NonNegativeSafeIntSchema.optional(),
  ttlMs: external_exports.number().int().min(1e3).max(18e4).optional(),
  expiresAtMs: NonNegativeSafeIntSchema.optional(),
  e2eeHintBlob: E2eeCipherBlobSchema.nullable().optional()
});
var ActiveLeaseSchema = strictObject({
  leaseId: UuidV4Schema,
  bucketId: BucketIdSchema,
  workloadKind: WorkloadKindSchema,
  estBurnPpmPerMin: NonNegativeSafeIntSchema,
  expiresAtMs: NonNegativeSafeIntSchema,
  e2eeHintBlob: E2eeCipherBlobSchema.nullable().optional(),
  isOwnOtherDevice: external_exports.boolean().optional()
});
var OutboundUsageEventSchema = strictObject({
  eventId: Hex64Schema,
  accountBlindId: Hex64Schema,
  bucketId: BucketIdSchema,
  occurredMinuteMs: NonNegativeSafeIntSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  totalTokens: NonNegativeSafeIntSchema,
  costMicroUsd: NonNegativeSafeIntSchema,
  pricingStatus: PricingStatusSchema,
  e2eeDetailBlob: E2eeCipherBlobSchema.nullable(),
  payloadHash: Hex64Schema
});
var OwnerSealedModelItemSchema = strictObject({
  scopeType: external_exports.enum(["window", "daily"]),
  scopeKey: external_exports.string().min(1).max(64),
  bucketId: BucketIdSchema,
  sealedModelBlob: OwnerSealedBlobSchema
});
var PromptCreditsSampleSchema = strictObject({
  available: external_exports.number().nullable(),
  monthly: external_exports.number().nullable(),
  unexpectedDrop: external_exports.boolean().optional()
});
var CalibrationSampleSchema = strictObject({
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  deltaRemainingPpm: PpmIntSchema,
  deltaCostMicroUsd: NonNegativeSafeIntSchema,
  sampledAtMinuteMs: NonNegativeSafeIntSchema
});
var DynamicPriceCatalogItemSchema = strictObject({
  modelPattern: external_exports.string().min(1).max(128),
  displayName: external_exports.string().min(1).max(128).optional(),
  familyBucket: external_exports.string().min(1).max(48),
  inputPerM: external_exports.number().min(0),
  outputPerM: external_exports.number().min(0),
  cacheReadPerM: external_exports.number().min(0),
  cacheWritePerM: external_exports.number().min(0),
  effectiveFromMs: NonNegativeSafeIntSchema.optional()
});
var SlotQueueItemSchema = strictObject({
  queueId: UuidV4Schema,
  accountBlindId: Hex64Schema,
  bucketId: BucketIdSchema,
  workloadKind: WorkloadKindSchema,
  status: external_exports.string().min(1).max(32),
  reservedFromMs: NonNegativeSafeIntSchema,
  reservedUntilMs: NonNegativeSafeIntSchema,
  graceRequestedAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  isOwn: external_exports.boolean().optional()
});
var SyncPulseRequestSchema = strictObject({
  schemaVersion: external_exports.literal(2),
  familyId: UuidV4Schema,
  activeAccountBlindId: Hex64Schema,
  knownPolicyRevision: NonNegativeSafeIntSchema,
  quotaSample: QuotaSampleEnvelopeSchema.nullable(),
  leaseAction: LeaseActionSchema,
  eventsBatch: external_exports.array(OutboundUsageEventSchema).max(100),
  ownerSealedModelBlobs: external_exports.array(OwnerSealedModelItemSchema).max(32).optional(),
  promptCredits: PromptCreditsSampleSchema.optional(),
  calibrationSamples: external_exports.array(CalibrationSampleSchema).max(32).optional(),
  knownPriceCatalogVersion: NonNegativeSafeIntSchema.optional(),
  reportingPaused: external_exports.boolean().optional()
});
var MemberBucketBudgetViewSchema = strictObject({
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  allocatedPpm: PpmIntSchema,
  burstMaxPpm: PpmIntSchema,
  approvedExtraPpm: PpmIntSchema,
  myUsedPpm: ExtendedPpmIntSchema,
  poolOfficialRemainingPpm: PpmIntSchema.nullable(),
  elasticFreezeFloorPpm: PpmIntSchema.optional(),
  elasticFrozen: external_exports.boolean(),
  hardBlockEnabled: external_exports.boolean()
});
var SyncPulseAckSchema = strictObject({
  inserted: NonNegativeSafeIntSchema,
  updated: NonNegativeSafeIntSchema,
  unchanged: NonNegativeSafeIntSchema
});
var ReconciliationBucketStatusSchema = strictObject({
  bucketId: BucketIdSchema,
  officialUsedPct: external_exports.number().min(0).max(100),
  reportedTotalUsedPct: external_exports.number().min(0).max(200),
  unattributedGapPct: external_exports.number().min(0).max(100),
  ghostDropPct: external_exports.number().min(0).max(100).default(0),
  status: external_exports.enum([
    "reconciled",
    "minor_drift",
    "alert_unattributed",
    "alert_ghost_drop"
  ]),
  suspectCount: NonNegativeSafeIntSchema.default(0)
});
var VotingQuorumModeSchema = external_exports.enum(["all", "active_24h", "online"]);
var PendingGrantSummarySchema = strictObject({
  grantId: UuidV4Schema,
  accountBlindId: Hex64Schema,
  requesterAccountBlindId: Hex64Schema.optional(),
  bucketId: BucketIdSchema,
  bucketOfficialRemainingPpm: PpmIntSchema.nullable().optional(),
  windowResetAtMs: NonNegativeSafeIntSchema,
  extraPpm: PpmIntSchema,
  status: external_exports.enum(["pending", "approved", "rejected", "expired", "withdrawn"]),
  e2eeReasonBlob: E2eeCipherBlobSchema.nullable().optional(),
  approveCount: NonNegativeSafeIntSchema.default(0),
  rejectCount: NonNegativeSafeIntSchema.default(0),
  requiredApprovals: NonNegativeSafeIntSchema.default(1),
  eligibleVoterCount: NonNegativeSafeIntSchema.default(1),
  myVote: external_exports.enum(["approve", "reject"]).nullable().optional(),
  expiresAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  quorumMode: VotingQuorumModeSchema.optional(),
  createdAtMs: NonNegativeSafeIntSchema
});
var SyncPulseMatchedResponseSchema = strictObject({
  serverTimeMs: NonNegativeSafeIntSchema,
  accountMatched: external_exports.literal(true),
  accessPolicy: AccessPolicySchema,
  policyRevision: NonNegativeSafeIntSchema,
  ack: SyncPulseAckSchema,
  myBucketBudgets: external_exports.array(MemberBucketBudgetViewSchema),
  peerActiveLeases: external_exports.array(ActiveLeaseSchema),
  adminPublicKeySpkiB64: external_exports.string().min(32).max(512).nullable().optional(),
  reconciliation: external_exports.array(ReconciliationBucketStatusSchema).optional(),
  pendingGrants: external_exports.array(PendingGrantSummarySchema).optional(),
  unreadChatCount: NonNegativeSafeIntSchema.optional(),
  droppedRestricted: external_exports.array(Hex64Schema).optional(),
  priceCatalogVersion: NonNegativeSafeIntSchema.optional(),
  priceCatalog: external_exports.array(DynamicPriceCatalogItemSchema).optional(),
  slotQueue: external_exports.array(SlotQueueItemSchema).optional()
});
var SyncPulseUnmatchedResponseSchema = strictObject({
  serverTimeMs: NonNegativeSafeIntSchema,
  accountMatched: external_exports.literal(false)
});
var SyncPulseResponseSchema = external_exports.discriminatedUnion("accountMatched", [
  SyncPulseMatchedResponseSchema,
  SyncPulseUnmatchedResponseSchema
]);
var DeviceEnrollRequestSchema = strictObject({
  enrollmentCode: external_exports.string().min(12).max(128),
  deviceId: UuidV4Schema,
  publicKeySpkiB64: external_exports.string().min(32).max(256),
  e2eeDeviceLabel: E2eeCipherBlobSchema.nullable().optional()
});
var QuotaOverrideRequestOutboundSchema = strictObject({
  grantId: UuidV4Schema,
  familyId: UuidV4Schema,
  accountBlindId: Hex64Schema,
  bucketId: BucketIdSchema,
  windowResetAtMs: NonNegativeSafeIntSchema,
  requestedExtraPpm: external_exports.number().int().min(1e4).max(1e6),
  e2eeReasonBlob: E2eeCipherBlobSchema.nullable()
});
var AgentGrantVoteRequestSchema = strictObject({
  familyId: UuidV4Schema,
  grantId: UuidV4Schema,
  voterAccountBlindId: Hex64Schema,
  vote: external_exports.enum(["approve", "reject"])
});
var ChatRoomKeyWrapItemSchema = strictObject({
  accountBlindId: Hex64Schema,
  keyVersion: external_exports.number().int().min(1).default(1),
  wrappedKeyBlob: OwnerSealedBlobSchema
});
var AgentChatRoomCreateSchema = strictObject({
  familyId: UuidV4Schema,
  roomId: UuidV4Schema,
  creatorAccountBlindId: Hex64Schema,
  e2eeRoomNameBlob: E2eeCipherBlobSchema,
  memberAccountBlindIds: external_exports.array(Hex64Schema).min(1).max(6),
  roomKeyWraps: external_exports.array(ChatRoomKeyWrapItemSchema).max(6).optional()
});
var AgentChatMessageCreateSchema = strictObject({
  familyId: UuidV4Schema,
  roomId: UuidV4Schema,
  msgId: UuidV4Schema,
  senderAccountBlindId: Hex64Schema,
  msgKind: external_exports.enum(["text", "quota_card", "grant_ref"]).default("text"),
  e2eeBodyBlob: E2eeCipherBlobSchema,
  sentAtMs: NonNegativeSafeIntSchema
});
var AgentWebHandoffRequestSchema = strictObject({
  familyId: UuidV4Schema,
  accountBlindId: Hex64Schema
});
var AgentIdentityProbeRequestSchema = strictObject({
  accountBlindId: Hex64Schema,
  familyId: UuidV4Schema.optional(),
  memberEcdhPublicJwk: external_exports.object({
    kty: external_exports.literal("EC"),
    crv: external_exports.literal("P-256"),
    x: external_exports.string().min(16).max(128),
    y: external_exports.string().min(16).max(128),
    ext: external_exports.boolean().optional()
  }).strict().optional()
});
var AgentIdentityProbeResponseSchema = strictObject({
  ok: external_exports.boolean(),
  accountMatched: external_exports.boolean(),
  accessPolicy: AccessPolicySchema.nullable().optional(),
  serverTimeMs: NonNegativeSafeIntSchema
});
var AgentGrantWithdrawRequestSchema = strictObject({
  grantId: UuidV4Schema
});
var AgentSlotQueueActionRequestSchema = strictObject({
  op: external_exports.enum(["reserve", "release", "request_grace"]),
  bucketId: BucketIdSchema,
  workloadKind: WorkloadKindSchema,
  durationMinutes: external_exports.number().int().min(1).max(480).optional(),
  targetLeaseId: UuidV4Schema.optional(),
  graceSeconds: external_exports.number().int().min(10).max(3600).optional()
});
var LocalSyncHealthSchema = strictObject({
  lastSuccessAtMs: NonNegativeSafeIntSchema.nullable().default(null),
  lastAttemptAtMs: NonNegativeSafeIntSchema.nullable().default(null),
  lastErrorCode: external_exports.string().max(128).nullable().default(null),
  pendingQueueCount: NonNegativeSafeIntSchema.default(0),
  consecutiveFailures: NonNegativeSafeIntSchema.default(0),
  clockOffsetMs: external_exports.number().int().min(-864e5).max(864e5).default(0),
  proxyActive: external_exports.boolean().default(false)
});
var LsSchemaHealthSchema = strictObject({
  status: external_exports.enum(["ok", "degraded", "drift_detected"]),
  unknownTagCount: NonNegativeSafeIntSchema,
  unknownTagsSample: external_exports.array(external_exports.number().int().min(0)).max(16).default([]),
  fallbackStreak: NonNegativeSafeIntSchema,
  totalDecoded: NonNegativeSafeIntSchema,
  lastUpdatedAtMs: NonNegativeSafeIntSchema
});
var BucketBurnRateSummarySchema = strictObject({
  bucketId: BucketIdSchema,
  estBurnPpmPerMin: external_exports.number().min(0),
  projectedExhaustAtMs: NonNegativeSafeIntSchema.nullable(),
  minutesToExhaust: external_exports.number().min(0).nullable(),
  willExhaustBeforeReset: external_exports.boolean(),
  sampleCount: NonNegativeSafeIntSchema
});
var GeminiFallbackHintSchema = strictObject({
  recommended: external_exports.boolean(),
  thirdPartyBucketId: BucketIdSchema,
  geminiBucketId: BucketIdSchema,
  thirdPartyRemainingPct: external_exports.number().min(0).max(100),
  geminiRemainingPct: external_exports.number().min(0).max(100),
  reasonZh: external_exports.string().max(240),
  reasonEn: external_exports.string().max(240)
});
var SpikeAlertStateSchema = strictObject({
  active: external_exports.boolean(),
  bucketId: BucketIdSchema,
  deltaPpm: PpmIntSchema,
  windowMinutes: external_exports.number().int().min(1).max(60),
  detectedAtMs: NonNegativeSafeIntSchema
});
var SwarmTreeRollupViewSchema = strictObject({
  rootSessionKey: external_exports.string().min(1).max(64),
  stepsCount: NonNegativeSafeIntSchema,
  totalTokens: NonNegativeSafeIntSchema,
  costMicroUsd: NonNegativeSafeIntSchema,
  thinkingTokens: NonNegativeSafeIntSchema,
  compactionTokens: NonNegativeSafeIntSchema
});
var QuietHoursConfigSchema = strictObject({
  enabled: external_exports.boolean().default(false),
  startHour: external_exports.number().int().min(0).max(23).default(23),
  endHour: external_exports.number().int().min(0).max(23).default(8),
  maxUtilizationPpm: PpmIntSchema.default(6e5)
});
var LocalQuotaBucketStateSchema = strictObject({
  bucketId: BucketIdSchema,
  displayName: external_exports.string().min(1).max(120),
  groupName: external_exports.string().min(1).max(120),
  window: external_exports.string().min(1).max(32),
  remainingFraction: external_exports.number().min(0).max(1),
  remainingPpm: PpmIntSchema,
  resetTimeIso: external_exports.string().nullable(),
  resetAtMs: NonNegativeSafeIntSchema.nullable(),
  untouched: external_exports.boolean(),
  likelyReset: external_exports.boolean()
});
var AiCreditsSnapshotSchema = strictObject({
  userTierId: external_exports.string().nullable(),
  userTierName: external_exports.string().nullable(),
  availablePromptCredits: external_exports.number().nullable(),
  availableFlowCredits: external_exports.number().nullable().optional().default(null),
  monthlyPromptCredits: external_exports.number().nullable(),
  monthlyFlowCredits: external_exports.number().nullable().optional().default(null)
});
var QuotaStateSnapshotSchema = strictObject({
  schemaVersion: external_exports.literal(2),
  locale: UiLocaleSchema,
  updatedAtMs: NonNegativeSafeIntSchema,
  quotaUpdatedAtMs: NonNegativeSafeIntSchema.optional(),
  grantsUpdatedAtMs: NonNegativeSafeIntSchema.nullable().optional(),
  lsVersion: external_exports.string().nullable(),
  mode: AccountRuntimeModeSchema,
  activeAccountBlindId: Hex64Schema.nullable(),
  confirmedAccountFingerprint: Hex64Schema.nullable(),
  pendingSwitch: external_exports.boolean(),
  storageUnverified: external_exports.boolean().optional(),
  reportingPaused: external_exports.boolean().optional(),
  inFlightReservedPpm: PpmIntSchema.optional(),
  promptCreditsUnexpectedDrop: external_exports.boolean().optional(),
  previousAvailablePromptCredits: external_exports.number().nullable().optional(),
  zeroCreditBurnEnabled: external_exports.boolean(),
  economyAutopilotEnabled: external_exports.boolean().default(false),
  economyAutoActivateBelowPpm: PpmIntSchema.default(15e4),
  economyTargetModel: external_exports.string().min(1).max(128).default("gemini-2.5-pro"),
  swarmPreflightMinRemainingPpm: PpmIntSchema,
  softWarn80Ppm: PpmIntSchema,
  sprintWarn95Ppm: PpmIntSchema,
  hardBlock100Ppm: ExtendedPpmIntSchema,
  runawayLoopHardCapPpm: ExtendedPpmIntSchema,
  quietHours: QuietHoursConfigSchema.optional(),
  composerHudEnabled: external_exports.boolean().default(true),
  composerLocalStatsEnabled: external_exports.boolean().default(true),
  composerCoexistCompact: external_exports.boolean().default(true),
  sidebarAccountSwitcherEnabled: external_exports.boolean().default(true),
  votePopupEnabled: external_exports.boolean().default(true),
  credits: AiCreditsSnapshotSchema.nullable(),
  buckets: external_exports.array(LocalQuotaBucketStateSchema),
  myBucketBudgets: external_exports.array(MemberBucketBudgetViewSchema),
  peerActiveLeases: external_exports.array(ActiveLeaseSchema),
  reconciliation: external_exports.array(ReconciliationBucketStatusSchema).optional(),
  pendingGrants: external_exports.array(PendingGrantSummarySchema).optional(),
  slotQueue: external_exports.array(SlotQueueItemSchema).optional(),
  unreadChatCount: NonNegativeSafeIntSchema.optional(),
  activeLocalContextTokens: NonNegativeSafeIntSchema.optional(),
  activeLocalCacheHitRatio: external_exports.number().min(0).max(1).optional(),
  syncHealth: LocalSyncHealthSchema.optional(),
  lsSchemaHealth: LsSchemaHealthSchema.optional(),
  burnRateByBucket: external_exports.record(BucketIdSchema, BucketBurnRateSummarySchema).optional(),
  bindingBucketId: BucketIdSchema.nullable().optional(),
  geminiFallbackHint: GeminiFallbackHintSchema.nullable().optional(),
  spikeAlert: SpikeAlertStateSchema.nullable().optional(),
  swarmTreeRollups: external_exports.array(SwarmTreeRollupViewSchema).max(16).optional(),
  configWarning: external_exports.string().max(256).nullable().optional()
});
var LocalConfigSchema = strictObject({
  schemaVersion: external_exports.literal(2),
  locale: UiLocaleSchema,
  deviceId: UuidV4Schema,
  familyId: UuidV4Schema.nullable().default(null),
  hubApiBaseUrl: external_exports.string().url().nullable().default(null),
  dashboardBaseUrl: external_exports.string().url().nullable().default(null),
  privacyMode: PrivacyModeSchema.default("e2ee_strict"),
  personalAccountBlindIds: external_exports.array(Hex64Schema).max(32).default([]),
  knownFamilyAccountBlindIds: external_exports.array(Hex64Schema).max(16).default([]),
  adminPublicKeySpkiB64: external_exports.string().min(32).max(512).nullable().default(null),
  clockOffsetMs: external_exports.number().int().min(-864e5).max(864e5).default(0),
  proxyUrl: external_exports.string().max(256).nullable().default(null),
  reportingPaused: external_exports.boolean().default(false),
  cnyRate: external_exports.number().min(1).max(20).default(7.25),
  knownPolicyRevision: NonNegativeSafeIntSchema.default(0),
  knownPriceCatalogVersion: NonNegativeSafeIntSchema.default(0),
  quietHours: QuietHoursConfigSchema.optional(),
  swarmTreeCostCapMicroUsd: NonNegativeSafeIntSchema.nullable().default(null),
  privacyBlurEnabled: external_exports.boolean().default(false),
  lastConfigSalvageWarning: external_exports.string().max(256).nullable().default(null),
  zeroCreditBurnEnabled: external_exports.boolean().default(true),
  /** Deprecated v1 flag — v2.0 NEVER auto-downgrades models; kept only for clean config migration. */
  economyAutopilotEnabled: external_exports.boolean().default(false),
  economyAutoActivateBelowPpm: PpmIntSchema.default(15e4),
  economyTargetModel: external_exports.string().min(1).max(128).default("gemini-2.5-pro"),
  swarmPreflightMinRemainingPpm: PpmIntSchema.default(2e5),
  softWarn80Ppm: PpmIntSchema.default(8e5),
  sprintWarn95Ppm: PpmIntSchema.default(95e4),
  hardBlock100Ppm: ExtendedPpmIntSchema.default(1e6),
  runawayLoopHardCapPpm: ExtendedPpmIntSchema.default(105e4),
  composerHudEnabled: external_exports.boolean().default(true),
  composerLocalStatsEnabled: external_exports.boolean().default(true),
  composerCoexistCompact: external_exports.boolean().default(true),
  sidebarAccountSwitcherEnabled: external_exports.boolean().default(true),
  votePopupEnabled: external_exports.boolean().default(true),
  experimentalLocalColdVaultSwap: external_exports.boolean().default(false)
});
var OutboundAuditEntrySchema = strictObject({
  timestampMs: NonNegativeSafeIntSchema,
  method: external_exports.enum(["GET", "POST", "PUT", "DELETE", "WS"]),
  url: external_exports.string().min(1).max(512),
  endpointPath: external_exports.string().min(1).max(256),
  byteLength: NonNegativeSafeIntSchema,
  dryRun: external_exports.boolean(),
  statusCode: external_exports.number().int().min(100).max(599).nullable(),
  schemaValidated: external_exports.literal(true),
  payload: external_exports.unknown()
});
var PrivacyPolicyViolationError = class extends Error {
  category;
  fieldPath;
  constructor(category, fieldPath, detail) {
    super(`[Zero-Exfiltration Violation: ${category}] at ${fieldPath}: ${detail}`);
    this.name = "PrivacyPolicyViolationError";
    this.category = category;
    this.fieldPath = fieldPath;
  }
};
var FORBIDDEN_KEY_CATEGORY_MAP = {
  // 01: Prompt & User Input
  prompt: "01_PROMPT_USER_INPUT",
  userinput: "01_PROMPT_USER_INPUT",
  lastuserinput: "01_PROMPT_USER_INPUT",
  query: "01_PROMPT_USER_INPUT",
  content: "01_PROMPT_USER_INPUT",
  messages: "01_PROMPT_USER_INPUT",
  userprompt: "01_PROMPT_USER_INPUT",
  // 02: AI Response & Thinking
  plannerresponse: "02_AI_RESPONSE_THINKING",
  thinking: "02_AI_RESPONSE_THINKING",
  reasoning: "02_AI_RESPONSE_THINKING",
  toolcalls: "02_AI_RESPONSE_THINKING",
  toolcall: "02_AI_RESPONSE_THINKING",
  toolargs: "02_AI_RESPONSE_THINKING",
  toolinput: "02_AI_RESPONSE_THINKING",
  toolresponse: "02_AI_RESPONSE_THINKING",
  transcript: "02_AI_RESPONSE_THINKING",
  // 03: Code, Diff & Raw Error Strings
  code: "03_CODE_DIFF_RAW_ERROR",
  diff: "03_CODE_DIFF_RAW_ERROR",
  patch: "03_CODE_DIFF_RAW_ERROR",
  errortext: "03_CODE_DIFF_RAW_ERROR",
  errormessage: "03_CODE_DIFF_RAW_ERROR",
  retryerrors: "03_CODE_DIFF_RAW_ERROR",
  stack: "03_CODE_DIFF_RAW_ERROR",
  stacktrace: "03_CODE_DIFF_RAW_ERROR",
  stderr: "03_CODE_DIFF_RAW_ERROR",
  stdout: "03_CODE_DIFF_RAW_ERROR",
  // 04: Workspace & File Paths
  cwd: "04_WORKSPACE_FILE_PATH",
  workspace: "04_WORKSPACE_FILE_PATH",
  workspacepath: "04_WORKSPACE_FILE_PATH",
  workspacepaths: "04_WORKSPACE_FILE_PATH",
  workspaceuris: "04_WORKSPACE_FILE_PATH",
  projectname: "04_WORKSPACE_FILE_PATH",
  projectpath: "04_WORKSPACE_FILE_PATH",
  transcriptpath: "04_WORKSPACE_FILE_PATH",
  artifactdirectorypath: "04_WORKSPACE_FILE_PATH",
  filepath: "04_WORKSPACE_FILE_PATH",
  // 05: Git Repository Identity
  giturl: "05_GIT_IDENTITY",
  remoteurl: "05_GIT_IDENTITY",
  branch: "05_GIT_IDENTITY",
  branchname: "05_GIT_IDENTITY",
  commit: "05_GIT_IDENTITY",
  commitsha: "05_GIT_IDENTITY",
  gitemail: "05_GIT_IDENTITY",
  // 06: Raw or Half-Masked Google Email
  email: "06_RAW_OR_MASKED_EMAIL",
  accountemail: "06_RAW_OR_MASKED_EMAIL",
  useremail: "06_RAW_OR_MASKED_EMAIL",
  emailmasked: "06_RAW_OR_MASKED_EMAIL",
  idtokenemail: "06_RAW_OR_MASKED_EMAIL",
  lastloginusername: "06_RAW_OR_MASKED_EMAIL",
  // 07: OAuth & Secret Credentials
  accesstoken: "07_OAUTH_OR_SECRET_TOKEN",
  refreshtoken: "07_OAUTH_OR_SECRET_TOKEN",
  idtoken: "07_OAUTH_OR_SECRET_TOKEN",
  csrftoken: "07_OAUTH_OR_SECRET_TOKEN",
  credential: "07_OAUTH_OR_SECRET_TOKEN",
  credentialblob: "07_OAUTH_OR_SECRET_TOKEN",
  passkey: "07_OAUTH_OR_SECRET_TOKEN",
  familypasskey: "07_OAUTH_OR_SECRET_TOKEN",
  ownerkey: "07_OAUTH_OR_SECRET_TOKEN",
  ownermasterkey: "07_OAUTH_OR_SECRET_TOKEN",
  adminprivatekey: "07_OAUTH_OR_SECRET_TOKEN",
  privatekey: "07_OAUTH_OR_SECRET_TOKEN",
  // Local-only session context/speed telemetry MUST NEVER be uploaded
  contextcategories: "02_AI_RESPONSE_THINKING",
  localsessiontelemetry: "02_AI_RESPONSE_THINKING",
  // 08: Cookies & WebView Session
  cookie: "08_COOKIE_WEBVIEW_STATE",
  cookies: "08_COOKIE_WEBVIEW_STATE",
  cfauthorization: "08_COOKIE_WEBVIEW_STATE",
  localstorage: "08_COOKIE_WEBVIEW_STATE",
  // 09: Windows Username, Hostname & Hardware IDs
  username: "09_OS_USER_HOST_HARDWARE",
  osusername: "09_OS_USER_HOST_HARDWARE",
  hostname: "09_OS_USER_HOST_HARDWARE",
  computername: "09_OS_USER_HOST_HARDWARE",
  macaddress: "09_OS_USER_HOST_HARDWARE",
  machineguid: "09_OS_USER_HOST_HARDWARE",
  serialnumber: "09_OS_USER_HOST_HARDWARE",
  // 10: Client IP & Geolocation
  ip: "10_CLIENT_IP_GEOLOCATION",
  clientip: "10_CLIENT_IP_GEOLOCATION",
  cfconnectingip: "10_CLIENT_IP_GEOLOCATION",
  geolocation: "10_CLIENT_IP_GEOLOCATION",
  city: "10_CLIENT_IP_GEOLOCATION",
  country: "10_CLIENT_IP_GEOLOCATION",
  // 11: Raw Conversation / Session UUIDs
  sessionid: "11_RAW_CONVERSATION_UUID",
  conversationid: "11_RAW_CONVERSATION_UUID",
  parentconversationid: "11_RAW_CONVERSATION_UUID",
  rootconversationid: "11_RAW_CONVERSATION_UUID",
  // 12: Personal Non-Family Bypass Activity Telemetry
  nonfamilybypass: "12_PERSONAL_BYPASS_ACTIVITY",
  activeaccountmode: "12_PERSONAL_BYPASS_ACTIVITY",
  personalbypass: "12_PERSONAL_BYPASS_ACTIVITY"
};
var OAUTH_ACCESS_RE = new RegExp(["ya", "29", "\\.[A-Za-z0-9._-]{6,}"].join(""));
var OAUTH_REFRESH_RE = new RegExp(["1", "//", "0[A-Za-z0-9._-]{6,}"].join(""));
var GITHUB_PAT_RE = new RegExp(["ghp", "_", "[A-Za-z0-9]{16,}"].join(""));
var GOOGLE_API_KEY_RE = new RegExp(["AIza", "Sy", "[A-Za-z0-9_-]{20,}"].join(""));
var JWT_RE = new RegExp(["\\bey", "J[A-Za-z0-9_-]{9,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\b"].join(""));
var PEM_KEY_RE = new RegExp(["-----BEGIN [A-Z0-9 ]*PRI", "VATE KEY-----"].join(""));
var EMAIL_VALUE_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
var MASKED_EMAIL_VALUE_RE = /[A-Za-z0-9]+\*{2,}@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
var WIN_PATH_VALUE_RE = /\b[A-Za-z]:[\\/][^\s"']+/;
var UNC_PATH_VALUE_RE = /\\\\[A-Za-z0-9_.-]+\\[A-Za-z0-9_.$ -]+/;
var POSIX_PATH_VALUE_RE = /(?:^|[\s"'])\/(?:Users|home|var|etc|opt|mnt|private)\/[^\s"']+/;
var GIT_REMOTE_VALUE_RE = /(?:ssh:\/\/git@|git@[A-Za-z0-9.-]+:|https?:\/\/[A-Za-z0-9.-]+\/[^\s"']+\.git\b)/i;
var IPV4_VALUE_RE = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/;
var IPV6_CANDIDATE_RE = /(?:^|[\s"'(\[=,/])([0-9a-fA-F:]{2,45}(?:%[A-Za-z0-9_.-]+)?)(?=$|[\s"')\],/;])/g;
function containsIpv6AddressLiteral(val) {
  if (!val.includes(":")) {
    return false;
  }
  const trimmed = val.trim().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (trimmed.includes(":") && net.isIP(trimmed) === 6) {
    return true;
  }
  IPV6_CANDIDATE_RE.lastIndex = 0;
  let match;
  while ((match = IPV6_CANDIDATE_RE.exec(val)) !== null) {
    const raw = (match[1] ?? "").split("%")[0] ?? "";
    if (!raw.includes(":")) {
      continue;
    }
    const colonCount = (raw.match(/:/g) ?? []).length;
    if (!raw.includes("::") && colonCount < 3) {
      continue;
    }
    if (net.isIP(raw) === 6) {
      return true;
    }
  }
  return false;
}
function normalizeKey(key) {
  return key.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}
function inspectStringValue(val, fieldPath) {
  if (val.toLowerCase().includes("non_family_bypass")) {
    throw new PrivacyPolicyViolationError("12_PERSONAL_BYPASS_ACTIVITY", fieldPath, "Personal non-family bypass state must never be reported");
  }
  if (OAUTH_ACCESS_RE.test(val) || OAUTH_REFRESH_RE.test(val) || GITHUB_PAT_RE.test(val) || GOOGLE_API_KEY_RE.test(val) || JWT_RE.test(val) || PEM_KEY_RE.test(val)) {
    throw new PrivacyPolicyViolationError("07_OAUTH_OR_SECRET_TOKEN", fieldPath, "Credential or secret token signature detected in outbound string");
  }
  if (GIT_REMOTE_VALUE_RE.test(val)) {
    throw new PrivacyPolicyViolationError("05_GIT_IDENTITY", fieldPath, "Git remote repository URL detected in outbound string");
  }
  if (MASKED_EMAIL_VALUE_RE.test(val) || EMAIL_VALUE_RE.test(val)) {
    throw new PrivacyPolicyViolationError("06_RAW_OR_MASKED_EMAIL", fieldPath, "Raw or half-masked email address detected in outbound string");
  }
  if (WIN_PATH_VALUE_RE.test(val) || UNC_PATH_VALUE_RE.test(val) || POSIX_PATH_VALUE_RE.test(val)) {
    throw new PrivacyPolicyViolationError("04_WORKSPACE_FILE_PATH", fieldPath, "Filesystem path detected in outbound string");
  }
  if (IPV4_VALUE_RE.test(val) || containsIpv6AddressLiteral(val)) {
    throw new PrivacyPolicyViolationError("10_CLIENT_IP_GEOLOCATION", fieldPath, "IPv4/IPv6 address literal detected in outbound string");
  }
}
function assertZeroForbiddenOutboundData(value, fieldPath = "$", seen = /* @__PURE__ */ new Set()) {
  if (value === null || value === void 0) {
    return;
  }
  if (typeof value === "string") {
    inspectStringValue(value, fieldPath);
    return;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return;
  }
  if (typeof value !== "object") {
    throw new PrivacyPolicyViolationError("03_CODE_DIFF_RAW_ERROR", fieldPath, `Unsupported non-JSON primitive type: ${typeof value}`);
  }
  if (seen.has(value)) {
    return;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertZeroForbiddenOutboundData(value[i], `${fieldPath}[${i}]`, seen);
    }
    return;
  }
  for (const [rawKey, childVal] of Object.entries(value)) {
    const childPath = `${fieldPath}.${rawKey}`;
    const norm = normalizeKey(rawKey);
    const forbiddenCategory = FORBIDDEN_KEY_CATEGORY_MAP[norm];
    if (forbiddenCategory) {
      throw new PrivacyPolicyViolationError(forbiddenCategory, childPath, `Forbidden outbound key "${rawKey}" is strictly prohibited`);
    }
    assertZeroForbiddenOutboundData(childVal, childPath, seen);
  }
}

// ../core/dist/crypto-e2ee.js
import { webcrypto } from "node:crypto";
var subtle = webcrypto.subtle;
var textEncoder = new TextEncoder();
var textDecoder = new TextDecoder();
var PBKDF2_ITERATIONS = 6e5;
var EMPTY_BODY_SHA256_HEX = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
function bytesToHex(bytes) {
  return Buffer.from(bytes).toString("hex");
}
function bytesToBase64Url(bytes) {
  return Buffer.from(bytes).toString("base64url");
}
function base64UrlToBytes(b64url) {
  if (!/^[A-Za-z0-9_-]+$/.test(b64url)) {
    throw new Error("Invalid base64url string");
  }
  return new Uint8Array(Buffer.from(b64url, "base64url"));
}
function bytesToBase64(bytes) {
  return Buffer.from(bytes).toString("base64");
}
function base64ToBytes(b64) {
  const std = b64.trim().replace(/-/g, "+").replace(/_/g, "/");
  return new Uint8Array(Buffer.from(std, "base64"));
}
function zeroizeBytes(buf) {
  if (buf) {
    buf.fill(0);
  }
}
async function sha256Bytes(data) {
  const input = typeof data === "string" ? textEncoder.encode(data) : data;
  const digest = await subtle.digest("SHA-256", input);
  return new Uint8Array(digest);
}
async function sha256Hex(data) {
  return bytesToHex(await sha256Bytes(data));
}
function stableStringify(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value).filter(([, v]) => v !== void 0).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}
async function computePayloadHash(payload) {
  return sha256Hex(stableStringify(payload));
}
async function computeFamilyKdfSalt(familyId) {
  const normalizedFamilyId = familyId.trim().toLowerCase();
  return sha256Bytes(`agy-fc-salt-v1:${normalizedFamilyId}`);
}
async function deriveSubkeysFromMasterKey(kMasterRaw, familyId) {
  if (kMasterRaw.byteLength !== 32) {
    throw new Error(`Expected 32-byte K_master, got ${kMasterRaw.byteLength}`);
  }
  const normalizedFamilyId = familyId.trim().toLowerCase();
  const salt = await computeFamilyKdfSalt(normalizedFamilyId);
  const masterCopy = new Uint8Array(kMasterRaw);
  const hkdfBaseKey = await subtle.importKey("raw", masterCopy, "HKDF", false, ["deriveBits", "deriveKey"]);
  const [kBlind, kE2ee, kSess, memberAuthBits, kChatBase] = await Promise.all([
    subtle.deriveKey({
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: textEncoder.encode("agy-fc/v1/account-blind")
    }, hkdfBaseKey, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]),
    subtle.deriveKey({
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: textEncoder.encode("agy-fc/v1/aes-256-gcm")
    }, hkdfBaseKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    subtle.deriveKey({
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: textEncoder.encode("agy-fc/v1/session-domain")
    }, hkdfBaseKey, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]),
    subtle.deriveBits({
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: textEncoder.encode("agy-fc/v2/member-web-auth")
    }, hkdfBaseKey, 256),
    subtle.deriveKey({
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: textEncoder.encode("agy-fc/v2/family-chat")
    }, hkdfBaseKey, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"])
  ]);
  const memberAuthProofHex = bytesToHex(new Uint8Array(memberAuthBits));
  return {
    familyId: normalizedFamilyId,
    kMasterRaw: masterCopy,
    kBlind,
    kE2ee,
    kSess,
    memberAuthProofHex,
    kChatBase,
    zeroizeMasterKey() {
      zeroizeBytes(masterCopy);
    }
  };
}
async function deriveFamilyKeys(passkey, familyId, iterations = PBKDF2_ITERATIONS) {
  const trimmedPasskey = passkey.trim();
  if (trimmedPasskey.length < 12) {
    throw new Error("Family Passkey must be at least 12 characters");
  }
  const normalizedFamilyId = familyId.trim().toLowerCase();
  const salt = await computeFamilyKdfSalt(normalizedFamilyId);
  const passkeyBytes = textEncoder.encode(trimmedPasskey);
  try {
    const baseKey = await subtle.importKey("raw", passkeyBytes, "PBKDF2", false, ["deriveBits"]);
    const masterBits = await subtle.deriveBits({
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations
    }, baseKey, 256);
    const kMasterRaw = new Uint8Array(masterBits);
    const derived = await deriveSubkeysFromMasterKey(kMasterRaw, normalizedFamilyId);
    zeroizeBytes(kMasterRaw);
    return derived;
  } finally {
    zeroizeBytes(passkeyBytes);
  }
}
async function computeAccountBlindId(kBlind, email) {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) {
    throw new Error("Invalid email format for blind ID computation");
  }
  const emailBytes = textEncoder.encode(normalized);
  try {
    const mac = await subtle.sign("HMAC", kBlind, emailBytes);
    return bytesToHex(new Uint8Array(mac));
  } finally {
    zeroizeBytes(emailBytes);
  }
}
async function deriveDevicePseudonymKey(kSess, deviceId) {
  const normalizedDeviceId = deviceId.trim().toLowerCase();
  const rawKeyBuf = await subtle.sign("HMAC", kSess, textEncoder.encode(normalizedDeviceId));
  const rawBytes = new Uint8Array(rawKeyBuf);
  try {
    return await subtle.importKey("raw", rawBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  } finally {
    zeroizeBytes(rawBytes);
  }
}
function writeUint64BigEndian(target, offset, value) {
  if (!Number.isInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`Invalid u64 integer value: ${value}`);
  }
  const big = BigInt(value);
  const view = new DataView(target.buffer, target.byteOffset, target.byteLength);
  view.setBigUint64(offset, big, false);
}
async function computeIdempotentEventId(devicePseudonymKey, conversationId, stepIndex) {
  const prefix = textEncoder.encode("agy-event-v2\0");
  const convBytes = textEncoder.encode(conversationId);
  const preimage = new Uint8Array(prefix.byteLength + 8 + convBytes.byteLength + 8);
  preimage.set(prefix, 0);
  writeUint64BigEndian(preimage, prefix.byteLength, convBytes.byteLength);
  preimage.set(convBytes, prefix.byteLength + 8);
  writeUint64BigEndian(preimage, prefix.byteLength + 8 + convBytes.byteLength, stepIndex);
  try {
    const mac = await subtle.sign("HMAC", devicePseudonymKey, preimage);
    return bytesToHex(new Uint8Array(mac));
  } finally {
    zeroizeBytes(convBytes);
    zeroizeBytes(preimage);
  }
}
async function computePseudonymousSessionKey(devicePseudonymKey, conversationId) {
  const prefix = textEncoder.encode("agy-session-v2\0");
  const convBytes = textEncoder.encode(conversationId);
  const preimage = new Uint8Array(prefix.byteLength + 8 + convBytes.byteLength);
  preimage.set(prefix, 0);
  writeUint64BigEndian(preimage, prefix.byteLength, convBytes.byteLength);
  preimage.set(convBytes, prefix.byteLength + 8);
  try {
    const mac = await subtle.sign("HMAC", devicePseudonymKey, preimage);
    return bytesToHex(new Uint8Array(mac));
  } finally {
    zeroizeBytes(convBytes);
    zeroizeBytes(preimage);
  }
}
function resolveAadComponents(ctx) {
  const familyId = ctx.familyId.trim().toLowerCase();
  switch (ctx.recordType) {
    case "member_profile":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: ctx.accountBlindId.toLowerCase(),
        timeScope: "0"
      };
    case "device_label":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: ctx.deviceId.toLowerCase(),
        timeScope: "0"
      };
    case "event_detail":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.accountBlindId.toLowerCase()}:${ctx.eventId.toLowerCase()}`,
        timeScope: String(ctx.occurredMinuteMs)
      };
    case "rollup_detail":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.accountBlindId.toLowerCase()}:${ctx.bucketId}`,
        timeScope: ctx.dayKey
      };
    case "lease_hint":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.leaseId.toLowerCase()}:${ctx.bucketId}`,
        // Fixed "0" so server-recomputed lease expiresAtMs never breaks AES-GCM AAD (`B-40`)
        timeScope: "0"
      };
    case "grant_note":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.grantId.toLowerCase()}:${ctx.accountBlindId.toLowerCase()}`,
        timeScope: String(ctx.windowResetAtMs)
      };
    case "chat_room_name":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: ctx.roomId.toLowerCase(),
        timeScope: String(ctx.keyVersion)
      };
    case "chat_msg":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.roomId.toLowerCase()}:${ctx.msgId.toLowerCase()}`,
        // Fixed "0" (`B-06`): roomId:msgId UUIDv4 already uniquely prevents cross-message substitution
        timeScope: "0"
      };
    case "owner_model_summary":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.accountBlindId.toLowerCase()}:${ctx.bucketId}`,
        timeScope: ctx.scopeKey
      };
    case "chat_room_key":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: `${ctx.roomId.toLowerCase()}:${ctx.recipientAccountBlindId.toLowerCase()}`,
        timeScope: String(ctx.keyVersion)
      };
    case "family_ledger":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: (ctx.subjectId ?? familyId).trim().toLowerCase(),
        timeScope: "0"
      };
    case "family_covenant":
      return {
        familyId,
        recordType: ctx.recordType,
        subjectId: (ctx.subjectId ?? familyId).trim().toLowerCase(),
        timeScope: "0"
      };
  }
}
function buildE2eeAadString(ctx) {
  const { familyId, recordType: recordType2, subjectId, timeScope } = resolveAadComponents(ctx);
  return `agy-fc-e2ee-v1|${familyId}|${recordType2}|${subjectId}|${timeScope}`;
}
function buildLegacyFallbackAadString(ctx) {
  const familyId = ctx.familyId.trim().toLowerCase();
  if (ctx.recordType === "chat_msg" && typeof ctx.sentAtMs === "number" && Number.isFinite(ctx.sentAtMs) && ctx.sentAtMs > 0) {
    return `agy-fc-e2ee-v1|${familyId}|chat_msg|${ctx.roomId.toLowerCase()}:${ctx.msgId.toLowerCase()}|${String(ctx.sentAtMs)}`;
  }
  if (ctx.recordType === "lease_hint" && typeof ctx.expiresAtMs === "number" && Number.isFinite(ctx.expiresAtMs) && ctx.expiresAtMs > 0) {
    return `agy-fc-e2ee-v1|${familyId}|lease_hint|${ctx.leaseId.toLowerCase()}:${ctx.bucketId}|${String(ctx.expiresAtMs)}`;
  }
  return null;
}
async function encryptE2eeBlob(kE2ee, payload, aadContext) {
  const iv = new Uint8Array(12);
  webcrypto.getRandomValues(iv);
  const aadBytes = textEncoder.encode(buildE2eeAadString(aadContext));
  const plaintextBytes = textEncoder.encode(JSON.stringify(payload));
  try {
    const cipherBuf = await subtle.encrypt({
      name: "AES-GCM",
      iv,
      additionalData: aadBytes,
      tagLength: 128
    }, kE2ee, plaintextBytes);
    return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(cipherBuf))}`;
  } finally {
    zeroizeBytes(plaintextBytes);
  }
}
async function decryptE2eeBlob(kE2ee, cipherBlob, aadContext) {
  const parts = cipherBlob.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new Error("Unsupported or malformed E2EE blob version");
  }
  const iv = base64UrlToBytes(parts[1]);
  const cipherAndTag = base64UrlToBytes(parts[2]);
  if (iv.byteLength !== 12 || cipherAndTag.byteLength < 16) {
    throw new Error("Malformed E2EE IV or authentication tag length");
  }
  const primaryAad = buildE2eeAadString(aadContext);
  let plainBuf;
  try {
    plainBuf = await subtle.decrypt({
      name: "AES-GCM",
      iv,
      additionalData: textEncoder.encode(primaryAad),
      tagLength: 128
    }, kE2ee, cipherAndTag);
  } catch (primaryErr) {
    const legacyAad = buildLegacyFallbackAadString(aadContext);
    if (!legacyAad || legacyAad === primaryAad) {
      throw primaryErr;
    }
    plainBuf = await subtle.decrypt({
      name: "AES-GCM",
      iv,
      additionalData: textEncoder.encode(legacyAad),
      tagLength: 128
    }, kE2ee, cipherAndTag);
  }
  const plainBytes = new Uint8Array(plainBuf);
  try {
    return JSON.parse(textDecoder.decode(plainBytes));
  } finally {
    zeroizeBytes(plainBytes);
  }
}
async function generateDeviceEd25519KeyPair() {
  const kp = await subtle.generateKey("Ed25519", true, [
    "sign",
    "verify"
  ]);
  const [spkiBuf, pkcs8Buf] = await Promise.all([
    subtle.exportKey("spki", kp.publicKey),
    subtle.exportKey("pkcs8", kp.privateKey)
  ]);
  const pkcs8Bytes = new Uint8Array(pkcs8Buf);
  const nonExtractablePriv = await subtle.importKey("pkcs8", pkcs8Bytes, "Ed25519", false, ["sign"]);
  return {
    publicKeySpkiB64: bytesToBase64(new Uint8Array(spkiBuf)),
    privateKeyPkcs8Bytes: pkcs8Bytes,
    privateKey: nonExtractablePriv,
    publicKey: kp.publicKey,
    zeroizePrivateKey() {
      zeroizeBytes(pkcs8Bytes);
    }
  };
}
async function importEd25519PrivateKeyFromPkcs8(pkcs8Bytes) {
  return subtle.importKey("pkcs8", pkcs8Bytes, "Ed25519", false, ["sign"]);
}
function buildCanonicalSignatureString(parts) {
  const method = parts.method.trim().toUpperCase();
  const pathAndQuery = parts.pathAndQuery.startsWith("/") ? parts.pathAndQuery : `/${parts.pathAndQuery}`;
  return [
    "agy-fc-sig-v1",
    method,
    pathAndQuery,
    parts.deviceId.trim().toLowerCase(),
    String(parts.timestampMs),
    parts.nonce.trim(),
    parts.bodySha256Hex.trim().toLowerCase()
  ].join("\n");
}
function generateRequestNonce() {
  const nonceBytes = new Uint8Array(16);
  webcrypto.getRandomValues(nonceBytes);
  return bytesToBase64Url(nonceBytes);
}
async function signCanonicalRequest(params) {
  const timestampMs = params.timestampMs ?? Date.now();
  const nonce = params.nonce ?? generateRequestNonce();
  const normalizedDeviceId = params.deviceId.trim().toLowerCase();
  const bodySha256Hex = params.rawBody === void 0 || params.rawBody === null || typeof params.rawBody === "string" && params.rawBody.length === 0 || params.rawBody instanceof Uint8Array && params.rawBody.byteLength === 0 ? EMPTY_BODY_SHA256_HEX : await sha256Hex(params.rawBody);
  const canonicalString = buildCanonicalSignatureString({
    method: params.method,
    pathAndQuery: params.pathAndQuery,
    deviceId: normalizedDeviceId,
    timestampMs,
    nonce,
    bodySha256Hex
  });
  const sigBuf = await subtle.sign("Ed25519", params.privateKey, textEncoder.encode(canonicalString));
  return {
    headers: {
      "X-Agy-Device-Id": normalizedDeviceId,
      "X-Agy-Timestamp": String(timestampMs),
      "X-Agy-Nonce": nonce,
      "X-Agy-Signature": bytesToBase64Url(new Uint8Array(sigBuf))
    },
    bodySha256Hex,
    canonicalString
  };
}
async function sealForOwnerPublicKey(ownerPublicKeySpkiB64, payload, aadContext) {
  const ownerPubBytes = base64ToBytes(ownerPublicKeySpkiB64.trim());
  const ownerPubKey = await subtle.importKey("spki", ownerPubBytes, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ephemeral = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const ephemSpkiBytes = new Uint8Array(await subtle.exportKey("spki", ephemeral.publicKey));
  const sharedBits = new Uint8Array(await subtle.deriveBits({ name: "ECDH", public: ownerPubKey }, ephemeral.privateKey, 256));
  const aadStr = buildE2eeAadString(aadContext);
  const aadBytes = textEncoder.encode(aadStr);
  const iv = new Uint8Array(12);
  webcrypto.getRandomValues(iv);
  const plaintextBytes = textEncoder.encode(JSON.stringify(payload));
  try {
    const hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, [
      "deriveKey"
    ]);
    const aesKey = await subtle.deriveKey({
      name: "HKDF",
      hash: "SHA-256",
      salt: ephemSpkiBytes,
      info: textEncoder.encode("agy-fc/v2/owner-sealed-box")
    }, hkdfKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    const ctBuf = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: aadBytes, tagLength: 128 }, aesKey, plaintextBytes);
    return `s1.${bytesToBase64Url(ephemSpkiBytes)}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ctBuf))}`;
  } finally {
    zeroizeBytes(sharedBits);
    zeroizeBytes(plaintextBytes);
  }
}
async function deriveChatRoomKey(kChatBase, roomId, keyVersion = 1) {
  const sig = await subtle.sign("HMAC", kChatBase, textEncoder.encode(`agy-fc-chat-room-v2:${roomId.trim().toLowerCase()}:v${keyVersion}`));
  const raw = new Uint8Array(sig);
  try {
    return await subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt"
    ]);
  } finally {
    zeroizeBytes(raw);
  }
}

// ../core/dist/win32-dpapi.js
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
var textEncoder2 = new TextEncoder();
var WIN32_VAULT_TARGET_PREFIX = "agy-family-control:vault:";
function buildVaultTargetName(familyId) {
  const norm = familyId.trim().toLowerCase();
  if (!/^[a-z0-9-]{4,64}$/.test(norm)) {
    throw new Error(`Invalid familyId for Win32 CredMan target: ${familyId}`);
  }
  return `${WIN32_VAULT_TARGET_PREFIX}${norm}`;
}
function buildDpapiEntropyBytes(familyId) {
  return textEncoder2.encode(`agy-fc-dpapi-v1:${familyId.trim().toLowerCase()}`);
}
function resolvePowerShellExecutable() {
  const sysRoot = process.env.SystemRoot || "C:\\Windows";
  const winPs = path.join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  if (fs.existsSync(winPs)) {
    return winPs;
  }
  return "powershell.exe";
}
var WIN32_VAULT_CSHARP_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class AgyFcWin32Vault {
    private const int CRYPTPROTECT_UI_FORBIDDEN = 0x1;
    private const uint CRED_TYPE_GENERIC = 1;
    private const uint CRED_PERSIST_LOCAL_MACHINE = 2;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct DATA_BLOB {
        public int cbData;
        public IntPtr pbData;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct CREDENTIAL {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptProtectData(
        ref DATA_BLOB pPlainText,
        string szDescription,
        ref DATA_BLOB pEntropy,
        IntPtr pReserved,
        IntPtr pPrompt,
        int dwFlags,
        out DATA_BLOB pCipherText);

    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CryptUnprotectData(
        ref DATA_BLOB pCipherText,
        IntPtr ppszDescription,
        ref DATA_BLOB pEntropy,
        IntPtr pReserved,
        IntPtr pPrompt,
        int dwFlags,
        out DATA_BLOB pPlainText);

    [DllImport("kernel32.dll")]
    private static extern IntPtr LocalFree(IntPtr hMem);

    [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredWrite([In] ref CREDENTIAL userCredential, [In] uint flags);

    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredRead(string target, uint type, int reservedFlag, out IntPtr credentialPtr);

    [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredDelete(string target, uint type, int flags);

    [DllImport("advapi32.dll", EntryPoint = "CredFree", SetLastError = true)]
    private static extern void CredFree([In] IntPtr cred);

    public static byte[] Protect(byte[] plain, byte[] entropy) {
        DATA_BLOB inBlob = new DATA_BLOB();
        DATA_BLOB entBlob = new DATA_BLOB();
        DATA_BLOB outBlob = new DATA_BLOB();
        inBlob.cbData = plain.Length;
        inBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, plain.Length));
        if (plain.Length > 0) Marshal.Copy(plain, 0, inBlob.pbData, plain.Length);
        entBlob.cbData = entropy.Length;
        entBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, entropy.Length));
        if (entropy.Length > 0) Marshal.Copy(entropy, 0, entBlob.pbData, entropy.Length);
        try {
            if (!CryptProtectData(ref inBlob, "agy-family-control", ref entBlob, IntPtr.Zero, IntPtr.Zero, CRYPTPROTECT_UI_FORBIDDEN, out outBlob)) {
                throw new Win32Exception(Marshal.GetLastWin32Error());
            }
            byte[] res = new byte[outBlob.cbData];
            if (outBlob.cbData > 0) Marshal.Copy(outBlob.pbData, res, 0, outBlob.cbData);
            return res;
        } finally {
            Marshal.FreeHGlobal(inBlob.pbData);
            Marshal.FreeHGlobal(entBlob.pbData);
            if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
        }
    }

    public static byte[] Unprotect(byte[] cipher, byte[] entropy) {
        DATA_BLOB inBlob = new DATA_BLOB();
        DATA_BLOB entBlob = new DATA_BLOB();
        DATA_BLOB outBlob = new DATA_BLOB();
        inBlob.cbData = cipher.Length;
        inBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, cipher.Length));
        if (cipher.Length > 0) Marshal.Copy(cipher, 0, inBlob.pbData, cipher.Length);
        entBlob.cbData = entropy.Length;
        entBlob.pbData = Marshal.AllocHGlobal(Math.Max(1, entropy.Length));
        if (entropy.Length > 0) Marshal.Copy(entropy, 0, entBlob.pbData, entropy.Length);
        try {
            if (!CryptUnprotectData(ref inBlob, IntPtr.Zero, ref entBlob, IntPtr.Zero, IntPtr.Zero, CRYPTPROTECT_UI_FORBIDDEN, out outBlob)) {
                throw new Win32Exception(Marshal.GetLastWin32Error());
            }
            byte[] res = new byte[outBlob.cbData];
            if (outBlob.cbData > 0) Marshal.Copy(outBlob.pbData, res, 0, outBlob.cbData);
            return res;
        } finally {
            Marshal.FreeHGlobal(inBlob.pbData);
            Marshal.FreeHGlobal(entBlob.pbData);
            if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
        }
    }

    public static void WriteCred(string target, byte[] blob) {
        if (blob.Length > 2560) throw new ArgumentOutOfRangeException("CredentialBlob exceeds Win32 2560-byte limit");
        IntPtr blobPtr = Marshal.AllocHGlobal(Math.Max(1, blob.Length));
        if (blob.Length > 0) Marshal.Copy(blob, 0, blobPtr, blob.Length);
        try {
            CREDENTIAL cred = new CREDENTIAL();
            cred.Type = CRED_TYPE_GENERIC;
            cred.TargetName = target;
            cred.UserName = "agy-family-control";
            cred.CredentialBlobSize = (uint)blob.Length;
            cred.CredentialBlob = blobPtr;
            cred.Persist = CRED_PERSIST_LOCAL_MACHINE;
            cred.Comment = "agy-family-control zero-knowledge DPAPI vault";
            if (!CredWrite(ref cred, 0)) {
                throw new Win32Exception(Marshal.GetLastWin32Error());
            }
        } finally {
            Marshal.FreeHGlobal(blobPtr);
        }
    }

    public static byte[] ReadCred(string target) {
        IntPtr credPtr = IntPtr.Zero;
        if (!CredRead(target, CRED_TYPE_GENERIC, 0, out credPtr)) {
            int err = Marshal.GetLastWin32Error();
            if (err == 1168) return null; // ERROR_NOT_FOUND
            throw new Win32Exception(err);
        }
        try {
            CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(credPtr, typeof(CREDENTIAL));
            byte[] res = new byte[cred.CredentialBlobSize];
            if (cred.CredentialBlobSize > 0 && cred.CredentialBlob != IntPtr.Zero) {
                Marshal.Copy(cred.CredentialBlob, res, 0, (int)cred.CredentialBlobSize);
            }
            return res;
        } finally {
            CredFree(credPtr);
        }
    }

    public static bool DeleteCred(string target) {
        if (!CredDelete(target, CRED_TYPE_GENERIC, 0)) {
            int err = Marshal.GetLastWin32Error();
            if (err == 1168) return false;
            throw new Win32Exception(err);
        }
        return true;
    }
}
"@

$stdinRaw = [Console]::In.ReadToEnd()
$req = ConvertFrom-Json -InputObject $stdinRaw
$op = [string]$req.op
switch ($op) {
    'protect' {
        $p = [Convert]::FromBase64String([string]$req.dataB64)
        $e = [Convert]::FromBase64String([string]$req.entB64)
        $c = [AgyFcWin32Vault]::Protect($p, $e)
        [Console]::Out.Write([Convert]::ToBase64String($c))
    }
    'unprotect' {
        $c = [Convert]::FromBase64String([string]$req.dataB64)
        $e = [Convert]::FromBase64String([string]$req.entB64)
        $p = [AgyFcWin32Vault]::Unprotect($c, $e)
        [Console]::Out.Write([Convert]::ToBase64String($p))
    }
    'vault_save' {
        $p = [Convert]::FromBase64String([string]$req.dataB64)
        $e = [Convert]::FromBase64String([string]$req.entB64)
        $c = [AgyFcWin32Vault]::Protect($p, $e)
        $envJson = '{"v":1,"ct":"' + [Convert]::ToBase64String($c) + '"}'
        $envBytes = [System.Text.Encoding]::UTF8.GetBytes($envJson)
        [AgyFcWin32Vault]::WriteCred([string]$req.target, $envBytes)
        [Console]::Out.Write('OK')
    }
    'vault_load' {
        $b = [AgyFcWin32Vault]::ReadCred([string]$req.target)
        if ($null -eq $b) {
            [Console]::Out.Write('NOT_FOUND')
        } else {
            $envText = [System.Text.Encoding]::UTF8.GetString($b)
            $envObj = ConvertFrom-Json -InputObject $envText
            if ([int]$envObj.v -ne 1 -or [string]::IsNullOrEmpty([string]$envObj.ct)) {
                throw 'Unsupported Win32 CredMan vault envelope version'
            }
            $c = [Convert]::FromBase64String([string]$envObj.ct)
            $e = [Convert]::FromBase64String([string]$req.entB64)
            $p = [AgyFcWin32Vault]::Unprotect($c, $e)
            [Console]::Out.Write([Convert]::ToBase64String($p))
        }
    }
    'cred_write' {
        $b = [Convert]::FromBase64String([string]$req.dataB64)
        [AgyFcWin32Vault]::WriteCred([string]$req.target, $b)
        [Console]::Out.Write('OK')
    }
    'cred_read' {
        $b = [AgyFcWin32Vault]::ReadCred([string]$req.target)
        if ($null -eq $b) { [Console]::Out.Write('NOT_FOUND') }
        else { [Console]::Out.Write([Convert]::ToBase64String($b)) }
    }
    'cred_delete' {
        $ok = [AgyFcWin32Vault]::DeleteCred([string]$req.target)
        if ($ok) { [Console]::Out.Write('DELETED') } else { [Console]::Out.Write('NOT_FOUND') }
    }
    default {
        throw "Unknown vault operation: $op"
    }
}
`;
var ENCODED_WIN32_VAULT_SCRIPT = Buffer.from(WIN32_VAULT_CSHARP_SCRIPT, "utf16le").toString("base64");
function invokeWin32VaultOp(request) {
  if (process.platform !== "win32") {
    throw new Error("Win32DpapiVaultProvider requires Windows (win32)");
  }
  const psExe = resolvePowerShellExecutable();
  const stdinJson = JSON.stringify(request);
  const res = spawnSync(psExe, [
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-EncodedCommand",
    ENCODED_WIN32_VAULT_SCRIPT
  ], {
    input: stdinJson,
    encoding: "utf8",
    shell: false,
    windowsHide: true,
    timeout: 45e3
  });
  if (res.error) {
    throw new Error(`Win32 DPAPI/CredMan invocation error: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(`Win32 DPAPI/CredMan exited with status ${res.status}: ${(res.stderr || "").trim()}`);
  }
  return (res.stdout || "").trim();
}
var Win32DpapiVaultProvider = class {
  protectBytes(plaintext, entropy) {
    const outB64 = invokeWin32VaultOp({
      op: "protect",
      dataB64: Buffer.from(plaintext).toString("base64"),
      entB64: Buffer.from(entropy).toString("base64")
    });
    return new Uint8Array(Buffer.from(outB64, "base64"));
  }
  unprotectBytes(ciphertext, entropy) {
    const outB64 = invokeWin32VaultOp({
      op: "unprotect",
      dataB64: Buffer.from(ciphertext).toString("base64"),
      entB64: Buffer.from(entropy).toString("base64")
    });
    return new Uint8Array(Buffer.from(outB64, "base64"));
  }
  saveFamilyVault(familyId, secrets) {
    if (secrets.kMasterRaw.byteLength !== 32) {
      throw new Error("kMasterRaw must be 32 bytes");
    }
    const target = buildVaultTargetName(familyId);
    const entropy = buildDpapiEntropyBytes(familyId);
    const inner = {
      km: Buffer.from(secrets.kMasterRaw).toString("base64"),
      pk: Buffer.from(secrets.ed25519PrivateKeyPkcs8).toString("base64"),
      ts: secrets.createdAtMs
    };
    const innerBytes = Buffer.from(JSON.stringify(inner), "utf8");
    try {
      invokeWin32VaultOp({
        op: "vault_save",
        target,
        dataB64: innerBytes.toString("base64"),
        entB64: Buffer.from(entropy).toString("base64")
      });
    } finally {
      innerBytes.fill(0);
    }
  }
  loadFamilyVault(familyId) {
    const target = buildVaultTargetName(familyId);
    const entropy = buildDpapiEntropyBytes(familyId);
    const rawOut = invokeWin32VaultOp({
      op: "vault_load",
      target,
      entB64: Buffer.from(entropy).toString("base64")
    });
    if (rawOut === "NOT_FOUND" || !rawOut) {
      return null;
    }
    const plainBytes = Buffer.from(rawOut, "base64");
    try {
      const inner = JSON.parse(plainBytes.toString("utf8"));
      return {
        kMasterRaw: new Uint8Array(Buffer.from(inner.km, "base64")),
        ed25519PrivateKeyPkcs8: new Uint8Array(Buffer.from(inner.pk, "base64")),
        createdAtMs: inner.ts
      };
    } finally {
      plainBytes.fill(0);
    }
  }
  deleteFamilyVault(familyId) {
    const target = buildVaultTargetName(familyId);
    const res = invokeWin32VaultOp({
      op: "cred_delete",
      target
    });
    return res === "DELETED";
  }
};
var InMemoryVaultProvider = class {
  store = /* @__PURE__ */ new Map();
  protectBytes(plaintext, entropy) {
    const tag = new Uint8Array(16);
    for (let i = 0; i < entropy.byteLength; i++) {
      tag[i % 16] = (tag[i % 16] ^ entropy[i] ^ i * 31 & 255) & 255;
    }
    const masked = new Uint8Array(16 + plaintext.byteLength);
    masked.set(tag, 0);
    for (let i = 0; i < plaintext.byteLength; i++) {
      masked[16 + i] = (plaintext[i] ^ tag[i % 16] ^ 165) & 255;
    }
    return masked;
  }
  unprotectBytes(ciphertext, entropy) {
    if (ciphertext.byteLength < 16) {
      throw new Error("Corrupted DPAPI test ciphertext");
    }
    const expectedTag = new Uint8Array(16);
    for (let i = 0; i < entropy.byteLength; i++) {
      expectedTag[i % 16] = (expectedTag[i % 16] ^ entropy[i] ^ i * 31 & 255) & 255;
    }
    for (let i = 0; i < 16; i++) {
      if (ciphertext[i] !== expectedTag[i]) {
        throw new Error("DPAPI entropy mismatch");
      }
    }
    const plain = new Uint8Array(ciphertext.byteLength - 16);
    for (let i = 0; i < plain.byteLength; i++) {
      plain[i] = (ciphertext[16 + i] ^ expectedTag[i % 16] ^ 165) & 255;
    }
    return plain;
  }
  saveFamilyVault(familyId, secrets) {
    const target = buildVaultTargetName(familyId);
    const entropy = buildDpapiEntropyBytes(familyId);
    const jsonBytes = Buffer.from(JSON.stringify({
      km: Buffer.from(secrets.kMasterRaw).toString("base64"),
      pk: Buffer.from(secrets.ed25519PrivateKeyPkcs8).toString("base64"),
      ts: secrets.createdAtMs
    }), "utf8");
    this.store.set(target, this.protectBytes(jsonBytes, entropy));
  }
  loadFamilyVault(familyId) {
    const target = buildVaultTargetName(familyId);
    const stored = this.store.get(target);
    if (!stored) {
      return null;
    }
    const entropy = buildDpapiEntropyBytes(familyId);
    const plain = this.unprotectBytes(stored, entropy);
    const parsed = JSON.parse(Buffer.from(plain).toString("utf8"));
    return {
      kMasterRaw: new Uint8Array(Buffer.from(parsed.km, "base64")),
      ed25519PrivateKeyPkcs8: new Uint8Array(Buffer.from(parsed.pk, "base64")),
      createdAtMs: parsed.ts
    };
  }
  deleteFamilyVault(familyId) {
    const target = buildVaultTargetName(familyId);
    return this.store.delete(target);
  }
};
var defaultVaultProvider = null;
function getDefaultVaultProvider() {
  if (!defaultVaultProvider) {
    defaultVaultProvider = process.platform === "win32" ? new Win32DpapiVaultProvider() : new InMemoryVaultProvider();
  }
  return defaultVaultProvider;
}

// ../core/dist/win32-fs-safe.js
import { randomBytes } from "node:crypto";
import fs2 from "node:fs";
import fsp from "node:fs/promises";
import path2 from "node:path";
var WIN32_FS_RETRY_DELAYS_MS = [15, 30, 60, 120];
var TRANSIENT_FS_CODES = /* @__PURE__ */ new Set([
  "EPERM",
  "EBUSY",
  "EACCES",
  "ENOTEMPTY",
  "EMFILE"
]);
function isTransientWindowsFsError(err) {
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = err.code;
  return typeof code === "string" && TRANSIENT_FS_CODES.has(code);
}
var sharedSleepBuffer = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms) {
  if (ms <= 0) {
    return;
  }
  Atomics.wait(sharedSleepBuffer, 0, 0, ms);
}
function withWindowsFsRetrySync(operation, delaysMs = WIN32_FS_RETRY_DELAYS_MS) {
  let lastErr;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return operation();
    } catch (err) {
      lastErr = err;
      if (!isTransientWindowsFsError(err) || attempt === delaysMs.length) {
        throw err;
      }
      sleepSync(delaysMs[attempt]);
    }
  }
  throw lastErr;
}
function ensureDirSync(dirPath) {
  if (fs2.existsSync(dirPath)) {
    return;
  }
  withWindowsFsRetrySync(() => {
    fs2.mkdirSync(dirPath, { recursive: true });
  });
}
function atomicWriteFileSync(targetPath, content) {
  const resolvedTarget = path2.resolve(targetPath);
  const parentDir = path2.dirname(resolvedTarget);
  ensureDirSync(parentDir);
  const randHex = randomBytes(6).toString("hex");
  const tempPath = path2.join(parentDir, `.${path2.basename(resolvedTarget)}.tmp-${process.pid}-${randHex}`);
  try {
    const fd = withWindowsFsRetrySync(() => fs2.openSync(tempPath, fs2.constants.O_CREAT | fs2.constants.O_EXCL | fs2.constants.O_WRONLY, 384));
    try {
      if (typeof content === "string") {
        fs2.writeFileSync(fd, content, { encoding: "utf8" });
      } else {
        fs2.writeFileSync(fd, content);
      }
      fs2.fsyncSync(fd);
    } finally {
      fs2.closeSync(fd);
    }
    withWindowsFsRetrySync(() => {
      fs2.renameSync(tempPath, resolvedTarget);
    });
  } catch (err) {
    try {
      if (fs2.existsSync(tempPath)) {
        withWindowsFsRetrySync(() => fs2.unlinkSync(tempPath));
      }
    } catch {
    }
    throw err;
  }
}
function safeUnlinkSync(filePath) {
  if (!fs2.existsSync(filePath)) {
    return false;
  }
  withWindowsFsRetrySync(() => {
    if (fs2.existsSync(filePath)) {
      fs2.unlinkSync(filePath);
    }
  });
  return true;
}
function safeCopyFileSync(srcPath, destPath) {
  ensureDirSync(path2.dirname(path2.resolve(destPath)));
  withWindowsFsRetrySync(() => {
    fs2.copyFileSync(srcPath, destPath);
  });
}
function safeRemoveRecursiveSync(targetPath) {
  const resolved = path2.resolve(targetPath);
  if (!fs2.existsSync(resolved)) {
    return;
  }
  const stat = withWindowsFsRetrySync(() => fs2.lstatSync(resolved));
  if (stat.isDirectory() && !stat.isSymbolicLink()) {
    const entries = withWindowsFsRetrySync(() => fs2.readdirSync(resolved));
    for (const entry of entries) {
      safeRemoveRecursiveSync(path2.join(resolved, entry));
    }
    withWindowsFsRetrySync(() => {
      if (fs2.existsSync(resolved)) {
        fs2.rmdirSync(resolved);
      }
    });
  } else {
    withWindowsFsRetrySync(() => {
      if (fs2.existsSync(resolved)) {
        fs2.unlinkSync(resolved);
      }
    });
  }
}

// ../core/dist/bucket-labels.js
var UNIFIED_ARGON_BUCKET_LABELS = Object.freeze({
  zh: {
    groupName: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
    shortGroup: "\u5B9E\u9A8C\u6A21\u578B",
    fiveHourTitle: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    weeklyTitle: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    models: "Gemini 4 Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B"
  },
  en: {
    groupName: "Frontier Experimental",
    shortGroup: "Experimental",
    fiveHourTitle: "Frontier Experimental \xB7 5-Hour Limit",
    weeklyTitle: "Frontier Experimental \xB7 Weekly Limit (7d Rolling)",
    models: "Gemini 4 Argon & frontier experimental models"
  }
});
function isFlowBucket(bucketId) {
  if (typeof bucketId !== "string") {
    return false;
  }
  return bucketId.trim().toLowerCase().includes("flow");
}

// ../core/dist/pricing-catalog.js
import fs3 from "node:fs";
import path3 from "node:path";
var ONE_MILLION_BIG = 1000000n;
var HALF_MILLION_BIG = 500000n;
var MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);
var DEFAULT_PRICE_CATALOG = [
  // ---- Gemini Pool ----
  {
    modelPattern: "gemini-2.5-flash-lite",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 1e5,
    outMicroPer1M: 4e5,
    cacheReadMicroPer1M: 25e3,
    cacheWriteMicroPer1M: 125e3
  },
  {
    modelPattern: "gemini-2.5-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 3e5,
    outMicroPer1M: 25e5,
    cacheReadMicroPer1M: 75e3,
    cacheWriteMicroPer1M: 375e3
  },
  {
    modelPattern: "gemini-2.5-pro",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 125e4,
    outMicroPer1M: 1e7,
    cacheReadMicroPer1M: 312500,
    cacheWriteMicroPer1M: 1562500
  },
  {
    modelPattern: "gemini-3-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 35e4,
    outMicroPer1M: 28e5,
    cacheReadMicroPer1M: 87500,
    cacheWriteMicroPer1M: 437500
  },
  {
    modelPattern: "gemini-3-pro",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 2e6,
    outMicroPer1M: 12e6,
    cacheReadMicroPer1M: 5e5,
    cacheWriteMicroPer1M: 25e5
  },
  {
    modelPattern: "gemini-3-8-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 75e4,
    outMicroPer1M: 375e4,
    cacheReadMicroPer1M: 75e3,
    cacheWriteMicroPer1M: 75e4
  },
  {
    modelPattern: "gemini-3.8-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 75e4,
    outMicroPer1M: 375e4,
    cacheReadMicroPer1M: 75e3,
    cacheWriteMicroPer1M: 75e4
  },
  {
    modelPattern: "gemini-3-8-flash",
    effectiveFromMs: 17987616e5,
    // 2027-01-01T00:00:00Z scheduled rate
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 15e5,
    outMicroPer1M: 75e5,
    cacheReadMicroPer1M: 15e4,
    cacheWriteMicroPer1M: 15e5
  },
  {
    modelPattern: "gemini-3.8-flash",
    effectiveFromMs: 17987616e5,
    // 2027-01-01T00:00:00Z scheduled rate
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 15e5,
    outMicroPer1M: 75e5,
    cacheReadMicroPer1M: 15e4,
    cacheWriteMicroPer1M: 15e5
  },
  {
    modelPattern: "gemini-4-flash",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 4e5,
    outMicroPer1M: 3e6,
    cacheReadMicroPer1M: 1e5,
    cacheWriteMicroPer1M: 5e5
  },
  {
    modelPattern: "gemini-4-hydrogen",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 15e5,
    outMicroPer1M: 75e5,
    cacheReadMicroPer1M: 75e3,
    cacheWriteMicroPer1M: 15e5
  },
  {
    modelPattern: "gemini-4-carbon",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 4e6,
    outMicroPer1M: 2e7,
    cacheReadMicroPer1M: 2e5,
    cacheWriteMicroPer1M: 4e6
  },
  {
    modelPattern: "gemini-4-pro",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 2e6,
    outMicroPer1M: 12e6,
    cacheReadMicroPer1M: 5e5,
    cacheWriteMicroPer1M: 25e5
  },
  {
    modelPattern: "gemini-4-neon",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 3e6,
    outMicroPer1M: 15e6,
    cacheReadMicroPer1M: 15e4,
    cacheWriteMicroPer1M: 3e6
  },
  {
    modelPattern: "orchestrator",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: false,
    inMicroPer1M: 125e4,
    outMicroPer1M: 1e7,
    cacheReadMicroPer1M: 312500,
    cacheWriteMicroPer1M: 1562500
  },
  {
    modelPattern: "gemini-flagship-fallback",
    effectiveFromMs: 0,
    bucketGroup: "gemini",
    isFlagshipFallback: true,
    inMicroPer1M: 25e5,
    outMicroPer1M: 15e6,
    cacheReadMicroPer1M: 625e3,
    cacheWriteMicroPer1M: 3125e3
  },
  // ---- Argon Experimental / Frontier Pool (2026-12 verified: $4/$20/$0.20/$4) ----
  {
    modelPattern: "gemini-4-argon",
    effectiveFromMs: 0,
    bucketGroup: "argon",
    isFlagshipFallback: false,
    inMicroPer1M: 4e6,
    outMicroPer1M: 2e7,
    cacheReadMicroPer1M: 2e5,
    cacheWriteMicroPer1M: 4e6
  },
  {
    modelPattern: "argon",
    effectiveFromMs: 0,
    bucketGroup: "argon",
    isFlagshipFallback: true,
    inMicroPer1M: 4e6,
    outMicroPer1M: 2e7,
    cacheReadMicroPer1M: 2e5,
    cacheWriteMicroPer1M: 4e6
  },
  // ---- Third-Party Frontier Pool (Claude & GPT — 2026-12 verified) ----
  {
    modelPattern: "claude-opus-5-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 4e6,
    outMicroPer1M: 2e7,
    cacheReadMicroPer1M: 4e5,
    cacheWriteMicroPer1M: 5e6
  },
  {
    modelPattern: "claude-sonnet-5-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 2e6,
    outMicroPer1M: 1e7,
    cacheReadMicroPer1M: 2e5,
    cacheWriteMicroPer1M: 25e5
  },
  {
    modelPattern: "claude-haiku-4-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 1e6,
    outMicroPer1M: 5e6,
    cacheReadMicroPer1M: 1e5,
    cacheWriteMicroPer1M: 125e4
  },
  {
    modelPattern: "claude-sonnet-4-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 3e6,
    outMicroPer1M: 15e6,
    cacheReadMicroPer1M: 3e5,
    cacheWriteMicroPer1M: 375e4
  },
  {
    modelPattern: "claude-sonnet-4-6",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 3e6,
    outMicroPer1M: 15e6,
    cacheReadMicroPer1M: 3e5,
    cacheWriteMicroPer1M: 375e4
  },
  {
    modelPattern: "claude-3-7-sonnet",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 3e6,
    outMicroPer1M: 15e6,
    cacheReadMicroPer1M: 3e5,
    cacheWriteMicroPer1M: 375e4
  },
  {
    modelPattern: "claude-opus-4-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 15e6,
    outMicroPer1M: 75e6,
    cacheReadMicroPer1M: 15e5,
    cacheWriteMicroPer1M: 1875e4
  },
  {
    modelPattern: "claude-opus-4-6",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 15e6,
    outMicroPer1M: 75e6,
    cacheReadMicroPer1M: 15e5,
    cacheWriteMicroPer1M: 1875e4
  },
  {
    modelPattern: "gpt-4.1",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 2e6,
    outMicroPer1M: 8e6,
    cacheReadMicroPer1M: 5e5,
    cacheWriteMicroPer1M: 2e6
  },
  {
    modelPattern: "gpt-4o",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 25e5,
    outMicroPer1M: 1e7,
    cacheReadMicroPer1M: 125e4,
    cacheWriteMicroPer1M: 25e5
  },
  {
    modelPattern: "gpt-5-mini",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 25e4,
    outMicroPer1M: 2e6,
    cacheReadMicroPer1M: 25e3,
    cacheWriteMicroPer1M: 25e4
  },
  {
    modelPattern: "gpt-5",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 125e4,
    outMicroPer1M: 1e7,
    cacheReadMicroPer1M: 125e3,
    cacheWriteMicroPer1M: 125e4
  },
  {
    modelPattern: "o3",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 1e7,
    outMicroPer1M: 4e7,
    cacheReadMicroPer1M: 25e5,
    cacheWriteMicroPer1M: 1e7
  },
  {
    modelPattern: "o4-mini",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 11e5,
    outMicroPer1M: 44e5,
    cacheReadMicroPer1M: 275e3,
    cacheWriteMicroPer1M: 11e5
  },
  {
    modelPattern: "gpt-oss-120b",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: false,
    inMicroPer1M: 1e6,
    outMicroPer1M: 4e6,
    cacheReadMicroPer1M: 25e4,
    cacheWriteMicroPer1M: 1e6
  },
  {
    modelPattern: "3p-flagship-fallback",
    effectiveFromMs: 0,
    bucketGroup: "3p",
    isFlagshipFallback: true,
    inMicroPer1M: 15e6,
    outMicroPer1M: 75e6,
    cacheReadMicroPer1M: 15e5,
    cacheWriteMicroPer1M: 1875e4
  }
];
var TIER_SUFFIX_RE = /(?:-(?:high|medium|low|thinking|tiered|preview|experimental|latest|exp|\d{8}))+$/i;
function normalizeModelIdentifier(rawModel) {
  const cleaned = (rawModel ?? "").trim().toLowerCase();
  if (!cleaned || cleaned === "unknown" || cleaned === "auto") {
    return "unknown";
  }
  const stripped = cleaned.replace(TIER_SUFFIX_RE, "");
  return stripped || cleaned;
}
function classifyModelBucketGroup(rawModel) {
  const norm = (rawModel ?? "").trim().toLowerCase();
  if (norm.includes("argon")) {
    return "argon";
  }
  if (norm.startsWith("gemini") || norm.includes("orchestrator") || norm.includes("hydrogen") || norm.includes("carbon") || norm.includes("neon") || norm.includes("flash")) {
    return "gemini";
  }
  return "3p";
}
function defaultFiveHourBucketForGroup(group) {
  switch (group) {
    case "gemini":
      return "gemini-5h";
    case "argon":
      return "argon-5h";
    case "3p":
      return "3p-5h";
  }
}
function defaultWeeklyBucketForGroup(group) {
  switch (group) {
    case "gemini":
      return "gemini-weekly";
    case "argon":
      return "argon-weekly";
    case "3p":
      return "3p-weekly";
  }
}
function assertValidTokenCount(name, val) {
  if (!Number.isInteger(val) || val < 0 || val > Number.MAX_SAFE_INTEGER) {
    throw new RangeError(`Invalid non-negative integer token count for ${name}: ${val}`);
  }
  return BigInt(val);
}
function resolvePriceCatalogEntry(rawModel, occurredAtMs, catalog = DEFAULT_PRICE_CATALOG) {
  const rawLower = (rawModel ?? "").trim().toLowerCase();
  const normalizedModel = normalizeModelIdentifier(rawLower);
  const eligible = catalog.filter((c) => c.effectiveFromMs <= occurredAtMs);
  if (normalizedModel !== "unknown") {
    const exactMatches = eligible.filter((c) => (!c.isFlagshipFallback || c.modelPattern === normalizedModel) && (c.modelPattern === normalizedModel || c.modelPattern === rawLower)).sort((a, b) => b.effectiveFromMs - a.effectiveFromMs);
    if (exactMatches.length > 0) {
      return {
        entry: exactMatches[0],
        pricingStatus: "priced",
        normalizedModel
      };
    }
    const prefixMatches = eligible.filter((c) => !c.isFlagshipFallback && (normalizedModel.startsWith(c.modelPattern) || rawLower.startsWith(c.modelPattern))).sort((a, b) => {
      if (b.modelPattern.length !== a.modelPattern.length) {
        return b.modelPattern.length - a.modelPattern.length;
      }
      return b.effectiveFromMs - a.effectiveFromMs;
    });
    if (prefixMatches.length > 0) {
      return {
        entry: prefixMatches[0],
        pricingStatus: "priced",
        normalizedModel
      };
    }
  }
  const bucketGroup = classifyModelBucketGroup(rawLower);
  const fallbacks = eligible.filter((c) => c.isFlagshipFallback && c.bucketGroup === bucketGroup).sort((a, b) => {
    if (b.inMicroPer1M !== a.inMicroPer1M) {
      return b.inMicroPer1M - a.inMicroPer1M;
    }
    return b.effectiveFromMs - a.effectiveFromMs;
  });
  const fallbackEntry = fallbacks[0] ?? DEFAULT_PRICE_CATALOG.find((c) => c.isFlagshipFallback && c.bucketGroup === "3p");
  return {
    entry: fallbackEntry,
    pricingStatus: "provisional_priced",
    normalizedModel
  };
}
function priceTokenUsage(params) {
  const occurredAtMs = params.occurredAtMs ?? Date.now();
  const catalog = params.catalog ?? DEFAULT_PRICE_CATALOG;
  const { entry, pricingStatus, normalizedModel } = resolvePriceCatalogEntry(params.model, occurredAtMs, catalog);
  const inTok = assertValidTokenCount("inputTokens", params.usage.inputTokens);
  const outTok = assertValidTokenCount("outputTokens", params.usage.outputTokens);
  const crTok = assertValidTokenCount("cacheReadTokens", params.usage.cacheReadTokens ?? 0);
  const cwTok = assertValidTokenCount("cacheWriteTokens", params.usage.cacheWriteTokens ?? 0);
  const extraThinkingTok = params.usage.thinkingAlreadyInOutput ? 0n : assertValidTokenCount("thinkingTokens", params.usage.thinkingTokens ?? 0);
  const totalTokensBig = inTok + outTok + crTok + cwTok + extraThinkingTok;
  if (totalTokensBig > MAX_SAFE_BIG) {
    throw new RangeError("Total token sum exceeds MAX_SAFE_INTEGER");
  }
  const thinkingRate = BigInt(entry.thinkingMicroPer1M ?? entry.outMicroPer1M);
  const numerator = inTok * BigInt(entry.inMicroPer1M) + outTok * BigInt(entry.outMicroPer1M) + crTok * BigInt(entry.cacheReadMicroPer1M) + cwTok * BigInt(entry.cacheWriteMicroPer1M) + extraThinkingTok * thinkingRate;
  const costMicroBig = (numerator + HALF_MILLION_BIG) / ONE_MILLION_BIG;
  if (costMicroBig > MAX_SAFE_BIG) {
    throw new RangeError("Computed costMicroUsd exceeds MAX_SAFE_INTEGER");
  }
  return {
    normalizedModel,
    matchedPattern: entry.modelPattern,
    bucketGroup: entry.bucketGroup,
    defaultFiveHourBucketId: defaultFiveHourBucketForGroup(entry.bucketGroup),
    defaultWeeklyBucketId: defaultWeeklyBucketForGroup(entry.bucketGroup),
    pricingStatus,
    totalTokens: Number(totalTokensBig),
    costMicroUsd: Number(costMicroBig)
  };
}
function normalizeFamilyBucketToGroup(familyBucket) {
  const lower = familyBucket.trim().toLowerCase();
  if (lower.includes("argon"))
    return "argon";
  if (lower.includes("gemini"))
    return "gemini";
  return "3p";
}
function convertWirePriceCatalogItems(items) {
  const out = [];
  for (const item of items) {
    const modelPattern = item.modelPattern.trim().toLowerCase();
    if (!modelPattern)
      continue;
    const bucketGroup = normalizeFamilyBucketToGroup(item.familyBucket);
    const toMicro = (usd) => Math.max(0, Math.round((Number.isFinite(usd) ? usd : 0) * 1e6));
    out.push({
      modelPattern,
      effectiveFromMs: item.effectiveFromMs ?? 0,
      bucketGroup,
      isFlagshipFallback: modelPattern.endsWith("fallback"),
      inMicroPer1M: toMicro(item.inputPerM),
      outMicroPer1M: toMicro(item.outputPerM),
      cacheReadMicroPer1M: toMicro(item.cacheReadPerM),
      cacheWriteMicroPer1M: toMicro(item.cacheWritePerM)
    });
  }
  return out;
}
function mergePriceCatalog(dynamicEntries, baseCatalog = DEFAULT_PRICE_CATALOG) {
  const byKey = /* @__PURE__ */ new Map();
  for (const entry of baseCatalog) {
    byKey.set(`${entry.modelPattern}@${entry.effectiveFromMs}`, entry);
  }
  for (const entry of dynamicEntries) {
    byKey.set(`${entry.modelPattern}@${entry.effectiveFromMs}`, entry);
  }
  return [...byKey.values()];
}
function saveDynamicPriceCatalog(pluginDataDir, catalog) {
  const filePath = path3.join(pluginDataDir, "price-catalog.json");
  atomicWriteFileSync(filePath, JSON.stringify(catalog, null, 2));
}
function loadDynamicPriceCatalog(pluginDataDir) {
  const filePath = path3.join(pluginDataDir, "price-catalog.json");
  if (!fs3.existsSync(filePath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(fs3.readFileSync(filePath, "utf8"));
    if (typeof parsed.version !== "number" || !Array.isArray(parsed.entries)) {
      return null;
    }
    const validEntries = parsed.entries.filter((e) => Boolean(e) && typeof e.modelPattern === "string" && typeof e.inMicroPer1M === "number" && typeof e.outMicroPer1M === "number" && typeof e.cacheReadMicroPer1M === "number" && typeof e.cacheWriteMicroPer1M === "number");
    return {
      version: parsed.version,
      updatedAtMs: typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : 0,
      entries: validEntries
    };
  } catch {
    return null;
  }
}

// ../core/dist/quota-engine.js
var PPM_SCALE = 1e6;
var SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1e3;
var HARD_LOCK_CLOCK_GRACE_MS = 5 * 60 * 1e3;
var QUOTA_TIER_THRESHOLDS = Object.freeze({
  L1_MAX_EXCLUSIVE: 50,
  L2_MIN: 50,
  L3_MIN: 70,
  L4_MIN: 85,
  L5_MIN: 95,
  L6_MIN: 100
});
var QUOTA_ALERT_TIERS = {
  L1_ABUNDANT: {
    tier: "L1_ABUNDANT",
    levelNum: 1,
    minUsedPct: 0,
    maxUsedPct: 49,
    colorHex: "#10B981",
    bgTint: "rgba(16, 185, 129, 0.14)",
    emoji: "\u{1F7E2}",
    labelZh: "\u5145\u88D5",
    labelEn: "Plenty",
    shortHintZh: "\u989D\u5EA6\u5145\u88D5\uFF0C\u653E\u5FC3\u4F7F\u7528",
    shortHintEn: "Plenty of quota available"
  },
  L2_STEADY: {
    tier: "L2_STEADY",
    levelNum: 2,
    minUsedPct: 50,
    maxUsedPct: 69,
    colorHex: "#0EA5E9",
    bgTint: "rgba(14, 165, 233, 0.14)",
    emoji: "\u{1F535}",
    labelZh: "\u6B63\u5E38",
    labelEn: "Normal",
    shortHintZh: "\u8282\u594F\u6B63\u5E38\uFF0C\u5E73\u7A33\u63A8\u8FDB",
    shortHintEn: "Normal healthy pace"
  },
  L3_NOTICE: {
    tier: "L3_NOTICE",
    levelNum: 3,
    minUsedPct: 70,
    maxUsedPct: 84,
    colorHex: "#EAB308",
    bgTint: "rgba(234, 179, 8, 0.16)",
    emoji: "\u{1F7E1}",
    labelZh: "\u6CE8\u610F",
    labelEn: "Notice",
    shortHintZh: "\u5DF2\u7528\u8FC7\u4E03\u6210\uFF0C\u6CE8\u610F\u957F\u4EFB\u52A1\u4E0E\u5E76\u53D1",
    shortHintEn: "Over 70% used; watch concurrency"
  },
  L4_WARNING: {
    tier: "L4_WARNING",
    levelNum: 4,
    minUsedPct: 85,
    maxUsedPct: 94,
    colorHex: "#F97316",
    bgTint: "rgba(249, 115, 22, 0.16)",
    emoji: "\u{1F7E0}",
    labelZh: "\u9884\u8B66",
    labelEn: "Warning",
    shortHintZh: "\u8FDB\u5165\u9884\u8B66\u533A\uFF0C\u5EFA\u8BAE\u9519\u5CF0\u6216\u7CBE\u7B80\u8C03\u7528",
    shortHintEn: "Approaching limit; pace carefully"
  },
  L5_CRITICAL: {
    tier: "L5_CRITICAL",
    levelNum: 5,
    minUsedPct: 95,
    maxUsedPct: 99,
    colorHex: "#EF4444",
    bgTint: "rgba(239, 68, 68, 0.18)",
    emoji: "\u{1F534}",
    labelZh: "\u5371\u6025",
    labelEn: "Critical",
    shortHintZh: "\u5373\u5C06\u89E6\u9876\uFF01\u53EF\u63D0\u524D\u53D1\u8D77\u4E34\u65F6\u63D0\u989D\u5BA1\u6279",
    shortHintEn: "Critically low! Request temporary override if needed"
  },
  L6_LOCKED: {
    tier: "L6_LOCKED",
    levelNum: 6,
    minUsedPct: 100,
    maxUsedPct: null,
    colorHex: "#BE123C",
    bgTint: "rgba(190, 18, 60, 0.22)",
    emoji: "\u{1F7E3}",
    labelZh: "\u5DF2\u9501\u5B9A",
    labelEn: "Locked",
    shortHintZh: "\u5DF2\u8FBE\u9650\u989D\uFF0C\u53EF\u7533\u8BF7\u5BB6\u5EAD\u6295\u7968\u4E34\u65F6\u63D0\u989D",
    shortHintEn: "Limit reached; request family override vote"
  }
};
var QUOTA_TIER_SPEC = Object.freeze({
  version: "0.4.0",
  thresholds: QUOTA_TIER_THRESHOLDS,
  creditHardLockRemainingPpm: 1e4,
  orderedTiers: Object.freeze([
    QUOTA_ALERT_TIERS.L1_ABUNDANT,
    QUOTA_ALERT_TIERS.L2_STEADY,
    QUOTA_ALERT_TIERS.L3_NOTICE,
    QUOTA_ALERT_TIERS.L4_WARNING,
    QUOTA_ALERT_TIERS.L5_CRITICAL,
    QUOTA_ALERT_TIERS.L6_LOCKED
  ]),
  byId: QUOTA_ALERT_TIERS
});
function sanitizeBucketId(rawId) {
  return rawId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "-").slice(0, 48);
}
function normalizeOfficialQuotaBuckets(raw, nowMs = Date.now()) {
  const groups = raw.response?.groups ?? raw.command?.data?.groups ?? [];
  const results = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const grp of groups) {
    const groupName = grp.groupName ?? grp.group_name ?? "Models";
    const buckets = grp.buckets ?? [];
    for (const b of buckets) {
      const rawId = b.bucketId ?? b.bucket_id ?? "";
      const bucketId = sanitizeBucketId(rawId);
      if (bucketId.length < 2 || seenIds.has(bucketId) || isFlowBucket(bucketId)) {
        continue;
      }
      const rawFrac = b.remainingFraction ?? b.remaining_fraction ?? 1;
      const remainingFraction = Math.min(1, Math.max(0, Number.isFinite(rawFrac) ? rawFrac : 1));
      const remainingPpm = Math.round(remainingFraction * PPM_SCALE);
      const rawReset = b.resetTime ?? b.reset_time ?? null;
      const parsedMs = typeof rawReset === "string" && rawReset.trim().length > 0 ? Date.parse(rawReset) : Number.NaN;
      const resetAtMs = Number.isFinite(parsedMs) ? parsedMs : null;
      const resetTimeIso = resetAtMs !== null ? new Date(resetAtMs).toISOString() : null;
      const untouched = remainingPpm === PPM_SCALE && resetAtMs === null;
      const likelyReset = resetAtMs !== null && resetAtMs <= nowMs;
      const displayName = b.displayName ?? b.display_name ?? bucketId;
      const windowStr = b.window ?? (bucketId.includes("weekly") ? "7d" : "5h");
      seenIds.add(bucketId);
      results.push({
        bucketId,
        displayName,
        groupName,
        window: windowStr,
        remainingFraction,
        remainingPpm,
        resetTimeIso,
        resetAtMs,
        untouched,
        likelyReset
      });
    }
  }
  return results;
}
function canRecordQuota(params) {
  if (params.pendingSwitch) {
    return false;
  }
  if (!params.lsAccountBlindId || !params.confirmedStorageAccountBlindId) {
    return false;
  }
  return params.lsAccountBlindId.toLowerCase() === params.confirmedStorageAccountBlindId.toLowerCase();
}
function analyzeQuotaCheckpointSegment(params) {
  const jumpPpm = params.currRemainingPpm - params.prevRemainingPpm;
  const resetAdvanced = params.prevResetAtMs !== null && params.currResetAtMs !== null && params.currResetAtMs > params.prevResetAtMs + 6e4;
  const windowResetJump = jumpPpm >= 15e4 || resetAdvanced;
  if (windowResetJump) {
    return {
      deltaPpm: 0,
      windowResetJump: true,
      hasRemoteGap: false,
      eligibleForLocalCalibration: false,
      estimatedFullPoolMicroUsd: null
    };
  }
  const deltaPpm = Math.max(0, params.prevRemainingPpm - params.currRemainingPpm);
  const significantDrop = deltaPpm >= 1e4;
  const hasRemoteGap = significantDrop && params.localSegmentStepsCount === 0;
  const eligibleForLocalCalibration = significantDrop && !hasRemoteGap && params.localSegmentStepsCount >= 3 && params.localSegmentCostMicroUsd > 0;
  const estimatedFullPoolMicroUsd = eligibleForLocalCalibration ? Math.round(params.localSegmentCostMicroUsd * PPM_SCALE / deltaPpm) : null;
  return {
    deltaPpm,
    windowResetJump: false,
    hasRemoteGap,
    eligibleForLocalCalibration,
    estimatedFullPoolMicroUsd
  };
}
function computeBucketBurnRateEwma(params) {
  const nowMs = params.nowMs ?? Date.now();
  const windowStartMs = nowMs - 60 * 6e4;
  const recent = params.samples.filter((s) => s.sampledAtMs >= windowStartMs && s.sampledAtMs <= nowMs).sort((a, b) => a.sampledAtMs - b.sampledAtMs);
  let ewmaPpmPerMin = 0;
  let validIntervals = 0;
  for (let i = 1; i < recent.length; i++) {
    const prev = recent[i - 1];
    const curr = recent[i];
    const dtMin = (curr.sampledAtMs - prev.sampledAtMs) / 6e4;
    if (dtMin < 0.25)
      continue;
    if (curr.remainingPpm - prev.remainingPpm >= 1e5) {
      ewmaPpmPerMin = 0;
      validIntervals = 0;
      continue;
    }
    const drop = Math.max(0, prev.remainingPpm - curr.remainingPpm);
    const rate = drop / dtMin;
    const ageMin = (nowMs - curr.sampledAtMs) / 6e4;
    const alpha = ageMin <= 15 ? 0.55 : 0.3;
    ewmaPpmPerMin = validIntervals === 0 ? rate : alpha * rate + (1 - alpha) * ewmaPpmPerMin;
    validIntervals += 1;
  }
  const roundedRate = Number(Math.max(0, ewmaPpmPerMin).toFixed(2));
  const minutesToExhaust = roundedRate >= 50 ? Number((Math.max(0, params.currentRemainingPpm) / roundedRate).toFixed(1)) : null;
  const projectedExhaustAtMs = minutesToExhaust !== null ? Math.round(nowMs + minutesToExhaust * 6e4) : null;
  const willExhaustBeforeReset = projectedExhaustAtMs !== null && params.resetAtMs !== null && params.resetAtMs > nowMs && projectedExhaustAtMs < params.resetAtMs;
  return {
    bucketId: params.bucketId,
    estBurnPpmPerMin: roundedRate,
    projectedExhaustAtMs,
    minutesToExhaust,
    willExhaustBeforeReset,
    sampleCount: recent.length
  };
}
function detectShortWindowSpike(params) {
  const nowMs = params.nowMs ?? Date.now();
  const windowMinutes = Math.max(1, Math.min(60, params.windowMinutes ?? 10));
  const thresholdPpm = params.thresholdPpm ?? 2e5;
  const cutoffMs = nowMs - windowMinutes * 6e4;
  const inWindow = params.samples.filter((s) => s.sampledAtMs >= cutoffMs && s.sampledAtMs <= nowMs).sort((a, b) => a.sampledAtMs - b.sampledAtMs);
  if (inWindow.length < 2) {
    return null;
  }
  let peakPpm = inWindow[0].remainingPpm;
  let maxDropPpm = 0;
  for (let i = 1; i < inWindow.length; i++) {
    const curr = inWindow[i];
    if (curr.remainingPpm - inWindow[i - 1].remainingPpm >= 1e5) {
      peakPpm = curr.remainingPpm;
      continue;
    }
    if (curr.remainingPpm > peakPpm) {
      peakPpm = curr.remainingPpm;
    }
    const drop = Math.max(0, peakPpm - curr.remainingPpm);
    if (drop > maxDropPpm) {
      maxDropPpm = drop;
    }
  }
  if (maxDropPpm < thresholdPpm) {
    return null;
  }
  return {
    active: true,
    bucketId: params.bucketId,
    deltaPpm: Math.min(PPM_SCALE, Math.round(maxDropPpm)),
    windowMinutes,
    detectedAtMs: nowMs
  };
}
function computeBindingBucketAndFallbackHint(buckets, nowMs = Date.now()) {
  const active = buckets.filter((b) => !isFlowBucket(b.bucketId) && !(b.resetAtMs !== null && b.resetAtMs + HARD_LOCK_CLOCK_GRACE_MS < nowMs && b.remainingPpm > 1e4));
  if (active.length === 0) {
    return { bindingBucketId: null, geminiFallbackHint: null };
  }
  const sorted = [...active].sort((a, b) => {
    if (a.remainingPpm !== b.remainingPpm) {
      return a.remainingPpm - b.remainingPpm;
    }
    const aWeekly = a.window === "7d" || a.bucketId.includes("weekly") ? 0 : 1;
    const bWeekly = b.window === "7d" || b.bucketId.includes("weekly") ? 0 : 1;
    return aWeekly - bWeekly;
  });
  const bindingBucketId = sorted[0]?.bucketId ?? null;
  const thirdPartyCandidates = active.filter((b) => b.bucketId.startsWith("3p"));
  const geminiCandidates = active.filter((b) => b.bucketId.startsWith("gemini"));
  let geminiFallbackHint = null;
  if (thirdPartyCandidates.length > 0 && geminiCandidates.length > 0) {
    const tightest3p = [...thirdPartyCandidates].sort((a, b) => a.remainingPpm - b.remainingPpm)[0];
    const tightestGemini = [...geminiCandidates].sort((a, b) => a.remainingPpm - b.remainingPpm)[0];
    const tpPct = Number((tightest3p.remainingPpm / 1e4).toFixed(1));
    const gemPct = Number((tightestGemini.remainingPpm / 1e4).toFixed(1));
    if (tpPct < 25 && gemPct >= 60) {
      geminiFallbackHint = {
        recommended: true,
        thirdPartyBucketId: tightest3p.bucketId,
        geminiBucketId: tightestGemini.bucketId,
        thirdPartyRemainingPct: tpPct,
        geminiRemainingPct: gemPct,
        reasonZh: `Claude/GPT \u6C60\uFF08${tightest3p.bucketId}\uFF09\u4EC5\u5269 ${tpPct}%\uFF0C\u800C Gemini \u6C60\u4ECD\u4F59 ${gemPct}%\uFF0C\u53EF\u624B\u52A8\u5207\u81F3 Gemini \u6A21\u578B\u7EE7\u7EED\u5DE5\u4F5C\uFF08\u7EDD\u4E0D\u81EA\u52A8\u964D\u6863\uFF09\u3002`,
        reasonEn: `Claude/GPT pool (${tightest3p.bucketId}) is low at ${tpPct}% while Gemini has ${gemPct}% left\u2014you may switch manually to a Gemini model (never auto-downgraded).`
      };
    }
  }
  return { bindingBucketId, geminiFallbackHint };
}

// ../core/dist/outbound-auditor.js
import { execFile } from "node:child_process";
import fs4 from "node:fs";
import http from "node:http";
import https from "node:https";
import net2 from "node:net";
import os from "node:os";
import path4 from "node:path";
import tls from "node:tls";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
var DEFAULT_AUDIT_MAX_FILE_BYTES = 5 * 1024 * 1024;
var DEFAULT_MAX_OUTBOUND_BODY_BYTES = 64 * 1024;
var COMMON_LOCAL_PROXY_PORTS = Object.freeze([
  7897,
  7890,
  10808,
  10809,
  1080,
  20171
]);
var WIN_INET_REG_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";
var PROXY_ENV_KEYS = [
  "HTTPS_PROXY",
  "https_proxy",
  "HTTP_PROXY",
  "http_proxy",
  "ALL_PROXY",
  "all_proxy"
];
var cachedWinSystemProxy = null;
function resolveDefaultOutboundAuditLogPath(env = process.env) {
  const localAppData = env.LOCALAPPDATA || path4.join(os.homedir(), "AppData", "Local");
  return path4.join(localAppData, "agy-family-control", "audit", "outbound-audit.jsonl");
}
function isLoopbackHost(hostname) {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return lower === "127.0.0.1" || lower === "localhost" || lower === "::1" || lower.startsWith("127.");
}
function normalizeProxyUrl(raw) {
  if (typeof raw !== "string")
    return null;
  let trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256 || /[\x00-\x1f\x7f\s'"`\\;$|&<>]/.test(trimmed)) {
    return null;
  }
  if (!trimmed.includes("://")) {
    trimmed = `http://${trimmed}`;
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  if (!parsed.hostname)
    return null;
  const port = parsed.port ? Number(parsed.port) : parsed.protocol === "https:" ? 443 : 80;
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return null;
  const host = parsed.hostname.includes(":") && !parsed.hostname.startsWith("[") ? `[${parsed.hostname}]` : parsed.hostname;
  return `${parsed.protocol}//${host}:${port}`;
}
function parseWindowsRegistryProxy(regOutput) {
  const text = String(regOutput || "");
  const enableMatch = text.match(/^[ \t]+ProxyEnable[ \t]+REG_\w+[ \t]+([^\r\n]+?)[ \t]*$/im);
  if (!enableMatch)
    return null;
  const rawEnable = enableMatch[1].trim();
  const enabled = /^0x/i.test(rawEnable) ? Number.parseInt(rawEnable, 16) : Number.parseInt(rawEnable, 10);
  if (enabled !== 1)
    return null;
  const serverMatch = text.match(/^[ \t]+ProxyServer[ \t]+REG_\w+[ \t]+([^\r\n]+?)[ \t]*$/im);
  const server = serverMatch?.[1]?.trim() ?? "";
  if (!server)
    return null;
  if (!server.includes("=")) {
    return normalizeProxyUrl(server);
  }
  const map = {};
  for (const part of server.split(";")) {
    const m = part.trim().match(/^([a-z0-9]+)\s*=\s*(.+)$/i);
    if (!m)
      continue;
    map[m[1].toLowerCase()] = m[2].trim();
  }
  return normalizeProxyUrl(map.https) ?? normalizeProxyUrl(map.http) ?? null;
}
function isBypassedByNoProxy(hostname, env) {
  const raw = env.NO_PROXY ?? env.no_proxy ?? "";
  if (!raw.trim())
    return false;
  const lowerHost = hostname.toLowerCase();
  for (const part of raw.split(",")) {
    const rule = part.trim().toLowerCase();
    if (!rule)
      continue;
    if (rule === "*")
      return true;
    const clean = rule.startsWith(".") ? rule.slice(1) : rule;
    if (lowerHost === clean || lowerHost.endsWith(`.${clean}`)) {
      return true;
    }
  }
  return false;
}
async function readWindowsSystemProxyUrl(env) {
  if (process.platform !== "win32" || env.NODE_TEST_CONTEXT) {
    return null;
  }
  const now = Date.now();
  if (cachedWinSystemProxy && cachedWinSystemProxy.expiresAtMs > now) {
    return cachedWinSystemProxy.proxyUrl;
  }
  try {
    const sysRoot = env.SystemRoot || "C:\\Windows";
    const regExe = path4.join(sysRoot, "System32", "reg.exe");
    const bin = fs4.existsSync(regExe) ? regExe : "reg.exe";
    const { stdout } = await execFileAsync(bin, ["query", WIN_INET_REG_KEY], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 800
    });
    const proxyUrl = parseWindowsRegistryProxy(stdout);
    cachedWinSystemProxy = { expiresAtMs: now + 3e4, proxyUrl };
    return proxyUrl;
  } catch {
    cachedWinSystemProxy = { expiresAtMs: now + 15e3, proxyUrl: null };
    return null;
  }
}
async function probeLocalTcpPort(port, timeoutMs = 120) {
  return new Promise((resolve) => {
    const sock = net2.createConnection({ host: "127.0.0.1", port });
    let settled = false;
    const done = (ok) => {
      if (!settled) {
        settled = true;
        sock.destroy();
        resolve(ok);
      }
    };
    sock.setTimeout(timeoutMs, () => done(false));
    sock.once("connect", () => done(true));
    sock.once("error", () => done(false));
  });
}
async function resolveOutboundProxyUrl(params) {
  let parsedTarget;
  try {
    parsedTarget = new URL(params.targetUrl);
  } catch {
    return null;
  }
  if (isLoopbackHost(parsedTarget.hostname)) {
    return null;
  }
  const env = params.env ?? process.env;
  if (isBypassedByNoProxy(parsedTarget.hostname, env)) {
    return null;
  }
  const explicit = normalizeProxyUrl(params.proxyUrl);
  if (explicit) {
    return explicit;
  }
  for (const key of PROXY_ENV_KEYS) {
    const envVal = normalizeProxyUrl(env[key]);
    if (envVal) {
      return envVal;
    }
  }
  if (params.detectSystemProxy !== false) {
    const sysProxy = await readWindowsSystemProxyUrl(env);
    if (sysProxy) {
      return sysProxy;
    }
  }
  if (params.probeCommonLocalPorts && !env.NODE_TEST_CONTEXT) {
    for (const port of COMMON_LOCAL_PROXY_PORTS) {
      if (await probeLocalTcpPort(port)) {
        return `http://127.0.0.1:${port}`;
      }
    }
  }
  return null;
}
async function fetchThroughHttpProxy(params) {
  const target = new URL(params.targetUrl);
  const proxy = new URL(params.proxyUrl);
  const targetPort = target.port ? Number(target.port) : target.protocol === "https:" ? 443 : 80;
  const proxyPort = proxy.port ? Number(proxy.port) : proxy.protocol === "https:" ? 443 : 80;
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };
    const onAbort = () => fail(new Error("Proxy request aborted"));
    if (params.signal.aborted) {
      onAbort();
      return;
    }
    params.signal.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => {
      params.signal.removeEventListener("abort", onAbort);
    };
    const connectReq = http.request({
      host: proxy.hostname,
      port: proxyPort,
      method: "CONNECT",
      path: `${target.hostname}:${targetPort}`,
      headers: {
        Host: `${target.hostname}:${targetPort}`
      }
    });
    connectReq.once("error", (err) => {
      cleanup();
      fail(err);
    });
    connectReq.once("connect", (proxyRes, socket) => {
      if (proxyRes.statusCode !== 200) {
        socket.destroy();
        cleanup();
        fail(new Error(`Proxy CONNECT failed with status ${proxyRes.statusCode ?? 0}`));
        return;
      }
      const tlsSocket = target.protocol === "https:" ? tls.connect({
        socket,
        servername: target.hostname
      }) : socket;
      const reqModule = target.protocol === "https:" ? https : http;
      const innerReq = reqModule.request({
        host: target.hostname,
        port: targetPort,
        path: `${target.pathname}${target.search}`,
        method: params.method,
        headers: {
          Host: target.host,
          ...params.headers,
          ...params.body !== null ? { "Content-Length": String(Buffer.byteLength(params.body, "utf8")) } : {}
        },
        createConnection: () => tlsSocket
      }, (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          tlsSocket.destroy();
          cleanup();
          fail(new Error(`Redirect response (${status}) blocked by redirect:error policy`));
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.once("end", () => {
          cleanup();
          if (!settled) {
            settled = true;
            const respHeaders = new Headers();
            for (const [k, v] of Object.entries(res.headers)) {
              if (Array.isArray(v)) {
                respHeaders.set(k, v.join(", "));
              } else if (typeof v === "string") {
                respHeaders.set(k, v);
              }
            }
            const buf = Buffer.concat(chunks);
            resolve(new Response(status === 204 || status === 304 ? null : buf, {
              status,
              headers: respHeaders
            }));
          }
        });
        res.once("error", (err) => {
          cleanup();
          fail(err);
        });
      });
      innerReq.once("error", (err) => {
        cleanup();
        fail(err);
      });
      if (params.body !== null) {
        innerReq.write(params.body);
      }
      innerReq.end();
    });
    connectReq.end();
  });
}
function validateOutboundTargetUrl(rawUrl, options) {
  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid outbound URL: ${rawUrl}`);
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new Error("Embedded credentials in outbound URL are strictly prohibited");
  }
  const isLocal = isLoopbackHost(parsedUrl.hostname);
  const allowedSecureProtocols = /* @__PURE__ */ new Set(["https:", "wss:"]);
  const allowedLocalProtocols = /* @__PURE__ */ new Set(["http:", "ws:", "https:", "wss:"]);
  if (options?.allowLocalhostHttp && isLocal) {
    if (!allowedLocalProtocols.has(parsedUrl.protocol)) {
      throw new Error(`Disallowed local protocol: ${parsedUrl.protocol}`);
    }
  } else if (!allowedSecureProtocols.has(parsedUrl.protocol)) {
    throw new Error(`Insecure outbound protocol "${parsedUrl.protocol}" rejected: HTTPS/WSS is strictly required`);
  }
  const queryObj = {};
  for (const [k, v] of parsedUrl.searchParams.entries()) {
    queryObj[k] = v;
  }
  assertZeroForbiddenOutboundData(queryObj, "$.urlQuery");
  const endpointPath = `${parsedUrl.pathname}${parsedUrl.search}`;
  const sanitizedOriginAndPath = `${parsedUrl.origin}${endpointPath}`;
  return { sanitizedOriginAndPath, endpointPath, parsedUrl };
}
function recordOutboundAudit(entryInput, options) {
  assertZeroForbiddenOutboundData(entryInput.payload, "$.audit.payload");
  const validatedEntry = OutboundAuditEntrySchema.parse(entryInput);
  const auditPath = path4.resolve(options?.auditFilePath ?? resolveDefaultOutboundAuditLogPath());
  const maxBytes = options?.maxFileBytes ?? DEFAULT_AUDIT_MAX_FILE_BYTES;
  ensureDirSync(path4.dirname(auditPath));
  const line = `${JSON.stringify(validatedEntry)}
`;
  const lineBytes = Buffer.byteLength(line, "utf8");
  withWindowsFsRetrySync(() => {
    let currentSize = 0;
    if (fs4.existsSync(auditPath)) {
      currentSize = fs4.statSync(auditPath).size;
    }
    if (currentSize > 0 && currentSize + lineBytes > maxBytes) {
      const backupPath = `${auditPath.replace(/\.jsonl$/i, "")}.1.jsonl`;
      safeUnlinkSync(backupPath);
      fs4.renameSync(auditPath, backupPath);
    }
    fs4.appendFileSync(auditPath, line, { encoding: "utf8", mode: 384 });
  });
  return validatedEntry;
}
function readRecentOutboundAuditEntries(options) {
  const auditPath = path4.resolve(options?.auditFilePath ?? resolveDefaultOutboundAuditLogPath());
  const backupPath = `${auditPath.replace(/\.jsonl$/i, "")}.1.jsonl`;
  const limit = Math.max(1, Math.min(500, options?.limit ?? 50));
  const lines = [];
  for (const file of [backupPath, auditPath]) {
    if (!fs4.existsSync(file)) {
      continue;
    }
    const text = withWindowsFsRetrySync(() => fs4.readFileSync(file, "utf8"));
    for (const ln of text.split(/\r?\n/)) {
      const trimmed = ln.trim();
      if (trimmed.length > 0) {
        lines.push(trimmed);
      }
    }
  }
  const tail = lines.slice(-limit).reverse();
  const entries = [];
  for (const rawLine of tail) {
    try {
      entries.push(OutboundAuditEntrySchema.parse(JSON.parse(rawLine)));
    } catch {
    }
  }
  return entries;
}
async function auditedFetch(params) {
  const { sanitizedOriginAndPath, endpointPath } = validateOutboundTargetUrl(params.url, { allowLocalhostHttp: params.allowLocalhostHttp });
  if (params.headers) {
    for (const [hk, hv] of Object.entries(params.headers)) {
      assertZeroForbiddenOutboundData(hv, `$.headers.${hk}`);
    }
  }
  let validatedPayload = null;
  let serializedBody = null;
  let byteLength = 0;
  if (params.payload !== void 0) {
    assertZeroForbiddenOutboundData(params.payload, "$.payload");
    validatedPayload = params.schema ? params.schema.parse(params.payload) : params.payload;
    serializedBody = JSON.stringify(validatedPayload);
    byteLength = Buffer.byteLength(serializedBody, "utf8");
    const maxBody = params.maxBodyBytes ?? DEFAULT_MAX_OUTBOUND_BODY_BYTES;
    if (byteLength > maxBody) {
      throw new RangeError(`Outbound payload size (${byteLength} bytes) exceeds hard cap (${maxBody} bytes)`);
    }
  }
  const dryRun = Boolean(params.dryRun);
  if (dryRun) {
    const auditEntry = recordOutboundAudit({
      timestampMs: Date.now(),
      method: params.method,
      url: sanitizedOriginAndPath,
      endpointPath,
      byteLength,
      dryRun: true,
      statusCode: null,
      schemaValidated: true,
      payload: validatedPayload
    }, {
      auditFilePath: params.auditFilePath,
      maxFileBytes: params.maxAuditFileBytes
    });
    return {
      dryRun: true,
      serializedBody,
      byteLength,
      auditEntry,
      response: null
    };
  }
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timeoutMs = params.timeoutMs ?? 8e3;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let statusCode = null;
  try {
    const headers = {
      ...serializedBody !== null ? { "Content-Type": "application/json" } : {},
      ...params.headers ?? {}
    };
    let response;
    let proxyUsed = false;
    const resolvedProxy = !params.fetchImpl ? await resolveOutboundProxyUrl({
      targetUrl: sanitizedOriginAndPath,
      proxyUrl: params.proxyUrl,
      detectSystemProxy: params.detectSystemProxy
    }) : null;
    if (resolvedProxy && !params.fetchImpl) {
      proxyUsed = true;
      response = await fetchThroughHttpProxy({
        targetUrl: sanitizedOriginAndPath,
        proxyUrl: resolvedProxy,
        method: params.method,
        headers,
        body: serializedBody,
        signal: controller.signal
      });
    } else {
      response = await fetchFn(sanitizedOriginAndPath, {
        method: params.method,
        headers,
        body: serializedBody ?? void 0,
        redirect: "error",
        // Iron rule: reject all 301/302 redirects (e.g. interactive HTML login hijacking)
        signal: controller.signal
      });
    }
    statusCode = response.status;
    const auditEntry = recordOutboundAudit({
      timestampMs: Date.now(),
      method: params.method,
      url: sanitizedOriginAndPath,
      endpointPath,
      byteLength,
      dryRun: false,
      statusCode,
      schemaValidated: true,
      payload: validatedPayload
    }, {
      auditFilePath: params.auditFilePath,
      maxFileBytes: params.maxAuditFileBytes
    });
    return {
      dryRun: false,
      serializedBody,
      byteLength,
      auditEntry,
      response,
      proxyUsed
    };
  } catch (err) {
    recordOutboundAudit({
      timestampMs: Date.now(),
      method: params.method,
      url: sanitizedOriginAndPath,
      endpointPath,
      byteLength,
      dryRun: false,
      statusCode,
      schemaValidated: true,
      payload: validatedPayload
    }, {
      auditFilePath: params.auditFilePath,
      maxFileBytes: params.maxAuditFileBytes
    });
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ../core/dist/protobuf-lite.js
var textDecoder2 = new TextDecoder("utf-8", { fatal: true });
var textEncoder3 = new TextEncoder();
var KNOWN_USAGE_WIRE_TAGS = /* @__PURE__ */ new Set([2, 3, 5, 6, 9, 10, 13]);
var LsSchemaHealthTracker = class {
  unknownTagCount = 0;
  unknownTagSet = /* @__PURE__ */ new Set();
  fallbackStreak = 0;
  totalDecoded = 0;
  lastUpdatedAtMs = 0;
  recordDecoded(unknownTags, nowMs = Date.now()) {
    this.totalDecoded += 1;
    this.fallbackStreak = 0;
    this.lastUpdatedAtMs = nowMs;
    for (const tag of unknownTags) {
      this.unknownTagCount += 1;
      if (this.unknownTagSet.size < 16) {
        this.unknownTagSet.add(tag);
      }
    }
  }
  recordFallback(nowMs = Date.now()) {
    this.fallbackStreak += 1;
    this.lastUpdatedAtMs = nowMs;
  }
  snapshot() {
    const status = this.unknownTagCount >= 3 || this.fallbackStreak >= 5 ? "drift_detected" : this.unknownTagCount > 0 || this.fallbackStreak >= 2 ? "degraded" : "ok";
    return {
      status,
      unknownTagCount: this.unknownTagCount,
      unknownTagsSample: [...this.unknownTagSet].sort((a, b) => a - b),
      fallbackStreak: this.fallbackStreak,
      totalDecoded: this.totalDecoded,
      lastUpdatedAtMs: this.lastUpdatedAtMs
    };
  }
  reset() {
    this.unknownTagCount = 0;
    this.unknownTagSet.clear();
    this.fallbackStreak = 0;
    this.totalDecoded = 0;
    this.lastUpdatedAtMs = 0;
  }
};
var globalLsSchemaHealthTracker = new LsSchemaHealthTracker();
function getGlobalLsSchemaHealth() {
  return globalLsSchemaHealthTracker.snapshot();
}
function readProtoVarint(buf, offset) {
  let result = 0n;
  let shift = 0n;
  for (let i = 0; i < 10; i++) {
    const pos = offset + i;
    if (pos >= buf.byteLength) {
      return null;
    }
    const byte = buf[pos];
    result |= BigInt(byte & 127) << shift;
    if ((byte & 128) === 0) {
      return { value: result, nextOffset: pos + 1 };
    }
    shift += 7n;
  }
  return null;
}
function scanProtoFields(buf, maxFields = 256) {
  const fields = [];
  let offset = 0;
  while (offset < buf.byteLength && fields.length < maxFields) {
    const keyRes = readProtoVarint(buf, offset);
    if (!keyRes || keyRes.value === 0n) {
      return null;
    }
    const tag = Number(keyRes.value >> 3n);
    const wireType = Number(keyRes.value & 0x07n);
    if (tag <= 0 || tag > 536870911) {
      return null;
    }
    offset = keyRes.nextOffset;
    if (wireType === 0) {
      const valRes = readProtoVarint(buf, offset);
      if (!valRes) {
        return null;
      }
      fields.push({ tag, wireType, varintValue: valRes.value });
      offset = valRes.nextOffset;
    } else if (wireType === 1) {
      if (offset + 8 > buf.byteLength) {
        return null;
      }
      fields.push({
        tag,
        wireType,
        bytesValue: buf.subarray(offset, offset + 8)
      });
      offset += 8;
    } else if (wireType === 2) {
      const lenRes = readProtoVarint(buf, offset);
      if (!lenRes || lenRes.value < 0n) {
        return null;
      }
      const byteLen = Number(lenRes.value);
      offset = lenRes.nextOffset;
      if (!Number.isSafeInteger(byteLen) || offset + byteLen > buf.byteLength) {
        return null;
      }
      fields.push({
        tag,
        wireType,
        bytesValue: buf.subarray(offset, offset + byteLen)
      });
      offset += byteLen;
    } else if (wireType === 5) {
      if (offset + 4 > buf.byteLength) {
        return null;
      }
      fields.push({
        tag,
        wireType,
        bytesValue: buf.subarray(offset, offset + 4)
      });
      offset += 4;
    } else {
      return null;
    }
  }
  return fields;
}
function tryDecodeModelString(bytes) {
  if (!bytes || bytes.byteLength < 2 || bytes.byteLength > 128) {
    return null;
  }
  try {
    const str = textDecoder2.decode(bytes).trim();
    if (/^[A-Za-z0-9][A-Za-z0-9._:/-]{1,120}$/.test(str)) {
      return str;
    }
    return null;
  } catch {
    return null;
  }
}
function toSafeNonNegativeInt(val) {
  if (val === void 0 || val < 0n || val > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(val);
}
function decodeGenMetadataBlob(blob) {
  const empty = {
    modelName: null,
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    apiProvider: null,
    thinkingTokens: null,
    responseTokens: null,
    serviceTier: null,
    unknownUsageTags: []
  };
  if (!blob || blob.byteLength === 0) {
    globalLsSchemaHealthTracker.recordFallback();
    return empty;
  }
  const topFields = scanProtoFields(blob, 512);
  if (!topFields) {
    globalLsSchemaHealthTracker.recordFallback();
    return empty;
  }
  let tieredModel = null;
  let baseModel = null;
  let modelEnum = 0;
  let inputTokens = null;
  let outputTokens = null;
  let cacheReadTokens = null;
  let apiProvider = null;
  let thinkingTokens = null;
  let responseTokens = null;
  let serviceTier = null;
  const unknownUsageTags = [];
  for (const tf of topFields) {
    if (tf.tag === 1 && tf.bytesValue) {
      const subFields = scanProtoFields(tf.bytesValue, 512);
      if (subFields) {
        for (const sf of subFields) {
          if (sf.tag === 3 && sf.varintValue !== void 0) {
            modelEnum = toSafeNonNegativeInt(sf.varintValue) ?? modelEnum;
          } else if (sf.tag === 21 && sf.bytesValue) {
            tieredModel = tryDecodeModelString(sf.bytesValue) ?? tieredModel;
          } else if (sf.tag === 19 && sf.bytesValue) {
            baseModel = tryDecodeModelString(sf.bytesValue) ?? baseModel;
          } else if (sf.tag === 4 && sf.wireType === 2 && sf.bytesValue) {
            const usageSub = scanProtoFields(sf.bytesValue, 64);
            if (usageSub) {
              for (const uf of usageSub) {
                if (uf.tag === 2 && uf.varintValue !== void 0) {
                  inputTokens = toSafeNonNegativeInt(uf.varintValue) ?? inputTokens;
                } else if (uf.tag === 3 && uf.varintValue !== void 0) {
                  outputTokens = toSafeNonNegativeInt(uf.varintValue) ?? outputTokens;
                } else if (uf.tag === 5 && uf.varintValue !== void 0) {
                  cacheReadTokens = toSafeNonNegativeInt(uf.varintValue) ?? cacheReadTokens;
                } else if (uf.tag === 6 && uf.varintValue !== void 0) {
                  apiProvider = toSafeNonNegativeInt(uf.varintValue) ?? apiProvider;
                } else if (uf.tag === 9 && uf.varintValue !== void 0) {
                  thinkingTokens = toSafeNonNegativeInt(uf.varintValue) ?? thinkingTokens;
                } else if (uf.tag === 10 && uf.varintValue !== void 0) {
                  responseTokens = toSafeNonNegativeInt(uf.varintValue) ?? responseTokens;
                } else if (uf.tag === 13 && uf.wireType === 2 && uf.bytesValue) {
                  const decodedTier = decodeProtoUtf8Safe(uf.bytesValue);
                  if (decodedTier) {
                    serviceTier = decodedTier;
                  }
                } else if (!KNOWN_USAGE_WIRE_TAGS.has(uf.tag)) {
                  unknownUsageTags.push(uf.tag);
                }
              }
            }
          }
        }
      }
    }
  }
  const resolvedModel = tieredModel ?? baseModel ?? KNOWN_AGY_MODEL_ENUMS.get(modelEnum) ?? null;
  if (resolvedModel === null && inputTokens === null && outputTokens === null && cacheReadTokens === null && thinkingTokens === null) {
    globalLsSchemaHealthTracker.recordFallback();
  } else {
    globalLsSchemaHealthTracker.recordDecoded(unknownUsageTags);
  }
  return {
    modelName: resolvedModel,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    apiProvider,
    thinkingTokens,
    responseTokens,
    serviceTier,
    unknownUsageTags
  };
}
var KNOWN_AGY_MODEL_ENUMS = /* @__PURE__ */ new Map([
  [342, "GPT-OSS 120B (Medium)"],
  [1016, "Gemini 3.1 Pro (High)"],
  [1026, "Claude Opus 4.6 (Thinking)"],
  [1035, "Claude Sonnet 4.6 (Thinking)"],
  [1071, "Gemini 3.6 Flash (High)"],
  [1132, "Gemini 3.5 Flash (High)"],
  [1298, "Gemini 3.7 Flash"],
  [1318, "Gemini 3.8 Flash (High)"],
  [1319, "Gemini 3.8 Flash (Medium)"],
  [1320, "Gemini 3.8 Flash"],
  [1401, "Claude Opus 5.5 (Medium)"],
  [1402, "Claude Opus 5.5 (High)"],
  [1417, "Gemini 4 Argon (High)"],
  [1418, "Gemini 4 Argon (Medium)"],
  [1419, "Gemini 4 Argon (Low)"],
  [1427, "Gemini 4 Carbon (High)"],
  [1437, "Gemini 4 Carbon (Medium)"],
  [1525, "Gemini 4 Hydrogen (High)"],
  [1526, "Gemini 4 Hydrogen (Medium)"],
  [1527, "Gemini 4 Hydrogen (Low)"],
  [1528, "Gemini 4 Hydrogen (XHigh)"],
  [1530, "Gemini 4 Hydrogen (High)"],
  [1531, "Gemini 4 Hydrogen (XHigh)"],
  [1532, "Gemini 4 Neon (High)"],
  [1533, "Gemini 4 Neon (Medium)"],
  [1535, "Gemini 4 Neon (XHigh)"],
  [1537, "Orchestrator (Neon)"],
  [1667, "Orchestrator (Carbon)"],
  [1668, "Orchestrator (Argon)"],
  [1669, "Gemini 4 Hydrogen (Orchestrator)"]
]);
function decodeProtoUtf8Safe(bytes) {
  if (!bytes || bytes.byteLength === 0)
    return "";
  try {
    return textDecoder2.decode(bytes).trim();
  } catch {
    return "";
  }
}
function decodeProtoDurationMs(bytes) {
  if (!bytes || bytes.byteLength === 0)
    return null;
  const f = scanProtoFields(bytes, 8);
  if (!f)
    return null;
  let seconds = 0;
  let nanos = 0;
  for (const field of f) {
    if (field.tag === 1 && field.varintValue !== void 0) {
      seconds = Number(BigInt.asIntN(64, field.varintValue));
    } else if (field.tag === 2 && field.varintValue !== void 0) {
      nanos = Number(BigInt.asIntN(64, field.varintValue));
    }
  }
  const ms = seconds * 1e3 + nanos / 1e6;
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms) : null;
}
function decodeFullGenerationMetrics(blob) {
  if (!blob || blob.byteLength === 0)
    return null;
  const topFields = scanProtoFields(blob, 512);
  if (!topFields)
    return null;
  const chatField = topFields.find((f) => f.tag === 1 && f.bytesValue);
  if (!chatField?.bytesValue)
    return null;
  const chatFields = scanProtoFields(chatField.bytesValue, 512);
  if (!chatFields)
    return null;
  let modelEnum = 0;
  let tieredModel = "";
  let responseModel = "";
  let ttftMs = null;
  let streamingMs = null;
  let usageBytes;
  let startBytes;
  for (const cf of chatFields) {
    if (cf.tag === 3 && cf.varintValue !== void 0) {
      modelEnum = toSafeNonNegativeInt(cf.varintValue) ?? 0;
    } else if (cf.tag === 4 && cf.bytesValue) {
      usageBytes = cf.bytesValue;
    } else if (cf.tag === 9 && cf.bytesValue) {
      startBytes = cf.bytesValue;
    } else if (cf.tag === 11 && cf.bytesValue) {
      ttftMs = decodeProtoDurationMs(cf.bytesValue);
    } else if (cf.tag === 12 && cf.bytesValue) {
      streamingMs = decodeProtoDurationMs(cf.bytesValue);
    } else if (cf.tag === 19 && cf.bytesValue) {
      responseModel = decodeProtoUtf8Safe(cf.bytesValue);
    } else if (cf.tag === 21 && cf.bytesValue) {
      tieredModel = decodeProtoUtf8Safe(cf.bytesValue);
    }
  }
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let thinkingTokens = 0;
  let responseTokens = 0;
  if (usageBytes) {
    const usageFields = scanProtoFields(usageBytes, 64);
    if (usageFields) {
      const unknownTags = [];
      for (const uf of usageFields) {
        if (uf.tag === 2 && uf.varintValue !== void 0) {
          inputTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 3 && uf.varintValue !== void 0) {
          outputTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 5 && uf.varintValue !== void 0) {
          cacheReadTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 9 && uf.varintValue !== void 0) {
          thinkingTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (uf.tag === 10 && uf.varintValue !== void 0) {
          responseTokens = toSafeNonNegativeInt(uf.varintValue) ?? 0;
        } else if (!KNOWN_USAGE_WIRE_TAGS.has(uf.tag)) {
          unknownTags.push(uf.tag);
        }
      }
      globalLsSchemaHealthTracker.recordDecoded(unknownTags);
    }
  }
  let context = null;
  if (startBytes) {
    const startFields = scanProtoFields(startBytes, 128);
    const ctxBytes = startFields?.find((f) => f.tag === 10 && f.bytesValue)?.bytesValue;
    if (ctxBytes) {
      const ctxFields = scanProtoFields(ctxBytes, 128);
      if (ctxFields) {
        let usedTokens = 0;
        let maxTokens = 0;
        let breakdownBytes;
        for (const f of ctxFields) {
          if (f.tag === 1 && f.varintValue !== void 0) {
            usedTokens = toSafeNonNegativeInt(f.varintValue) ?? 0;
          } else if (f.tag === 3 && f.bytesValue) {
            breakdownBytes = f.bytesValue;
          } else if (f.tag === 4 && f.varintValue !== void 0) {
            maxTokens = toSafeNonNegativeInt(f.varintValue) ?? 0;
          }
        }
        if (maxTokens > 0) {
          const categories = [];
          if (breakdownBytes) {
            const bdFields = scanProtoFields(breakdownBytes, 128);
            for (const bf of bdFields ?? []) {
              if (bf.tag !== 1 || !bf.bytesValue)
                continue;
              const grpFields = scanProtoFields(bf.bytesValue, 128);
              if (!grpFields)
                continue;
              let label = "";
              let tokens = 0;
              const children = [];
              for (const gf of grpFields) {
                if (gf.tag === 1 && gf.bytesValue) {
                  label = decodeProtoUtf8Safe(gf.bytesValue);
                } else if (gf.tag === 4 && gf.varintValue !== void 0) {
                  tokens = toSafeNonNegativeInt(gf.varintValue) ?? 0;
                } else if (gf.tag === 5 && gf.bytesValue) {
                  const cf = scanProtoFields(gf.bytesValue, 32);
                  if (cf) {
                    const cLabel = decodeProtoUtf8Safe(cf.find((x) => x.tag === 1 && x.bytesValue)?.bytesValue);
                    const cTok = toSafeNonNegativeInt(cf.find((x) => x.tag === 3 && x.varintValue !== void 0)?.varintValue) ?? 0;
                    if (cLabel || cTok > 0) {
                      children.push({ label: cLabel, tokens: cTok });
                    }
                  }
                }
              }
              if (label || tokens > 0) {
                categories.push({ label, tokens, children });
              }
            }
          }
          context = { usedTokens, maxTokens, categories };
        }
      }
    }
  }
  const modelName = tieredModel || responseModel || KNOWN_AGY_MODEL_ENUMS.get(modelEnum) || "unknown";
  return {
    modelName,
    responseModel: responseModel || modelName,
    inputTokens,
    cacheReadTokens,
    outputTokens,
    thinkingTokens,
    responseTokens,
    ttftMs,
    streamingMs,
    context
  };
}
function decodeStepGenMetadataIndex(blob) {
  const topFields = scanProtoFields(blob);
  if (!topFields) {
    return null;
  }
  for (const tf of topFields) {
    if (tf.tag === 20 && tf.bytesValue) {
      const sub = scanProtoFields(tf.bytesValue);
      if (sub) {
        for (const sf of sub) {
          if (sf.tag === 3 && sf.varintValue !== void 0) {
            return toSafeNonNegativeInt(sf.varintValue);
          }
        }
      }
    }
  }
  return null;
}
function decodeCompactionCheckpointTokens(blob) {
  if (!blob || blob.byteLength === 0) {
    return 0;
  }
  const topFields = scanProtoFields(blob);
  if (!topFields) {
    return 0;
  }
  let tokens = 0;
  for (const tf of topFields) {
    if (tf.tag === 9 && tf.varintValue !== void 0) {
      tokens = Math.max(tokens, toSafeNonNegativeInt(tf.varintValue) ?? 0);
    } else if (tf.tag === 28 && tf.bytesValue) {
      const sub = scanProtoFields(tf.bytesValue);
      if (sub) {
        for (const sf of sub) {
          if (sf.tag === 2 && sf.varintValue !== void 0) {
            tokens = Math.max(tokens, toSafeNonNegativeInt(sf.varintValue) ?? 0);
          }
        }
      }
    }
  }
  return tokens;
}

// ../core/dist/sqlite-calibrator.js
import { randomUUID } from "node:crypto";
import fs5 from "node:fs";
import os2 from "node:os";
import path5 from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
var MAX_SINGLE_DB_SNAPSHOT_BYTES = 64 * 1024 * 1024;
var MAX_BATCH_SNAPSHOT_BYTES = 128 * 1024 * 1024;
function getFileStatOrZero(filePath) {
  try {
    return fs5.statSync(filePath);
  } catch {
    return null;
  }
}
function buildStatFingerprint(stat) {
  return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
}
function toImmutableSqliteUri(filePath) {
  const fileUrl = pathToFileURL(path5.resolve(filePath)).href;
  return `${fileUrl.replace(/^file:\/\/\//, "file:/")}?mode=ro&immutable=1`;
}
function copyHotDbSnapshotAndQuery(resolvedDbPath, walPath, walSize, dbSize, budget, queryFn) {
  const maxSingle = budget.maxSingleDbBytes ?? MAX_SINGLE_DB_SNAPSHOT_BYTES;
  const maxBatch = budget.maxBatchBytes ?? MAX_BATCH_SNAPSHOT_BYTES;
  const totalCopyBytes = dbSize + walSize;
  if (totalCopyBytes > maxSingle) {
    throw new RangeError(`Active WAL database exceeds single-DB snapshot cap (${totalCopyBytes} > ${maxSingle})`);
  }
  if (budget.bytesCopiedSoFar + totalCopyBytes > maxBatch) {
    throw new RangeError(`Batch WAL snapshot budget exhausted (${budget.bytesCopiedSoFar + totalCopyBytes} > ${maxBatch})`);
  }
  const tempBase = budget.tempRootDir ?? os2.tmpdir();
  ensureDirSync(tempBase);
  const snapDir = path5.join(tempBase, `agy-fc-ro-${randomUUID()}`);
  ensureDirSync(snapDir);
  const snapDbPath = path5.join(snapDir, "snapshot.db");
  const snapWalPath = path5.join(snapDir, "snapshot.db-wal");
  let db = null;
  try {
    safeCopyFileSync(resolvedDbPath, snapDbPath);
    if (walSize > 0 && fs5.existsSync(walPath)) {
      safeCopyFileSync(walPath, snapWalPath);
    }
    budget.bytesCopiedSoFar += totalCopyBytes;
    db = new DatabaseSync(snapDbPath, { open: true });
    return queryFn(db);
  } finally {
    try {
      db?.close();
    } catch {
    }
    safeRemoveRecursiveSync(snapDir);
  }
}
function openReadOnlyDatabase(dbPath, queryFn, batchBudget) {
  const resolvedDbPath = path5.resolve(dbPath);
  const statBefore = getFileStatOrZero(resolvedDbPath);
  if (!statBefore || !statBefore.isFile()) {
    throw new Error(`SQLite file not found: ${resolvedDbPath}`);
  }
  const journalPath = `${resolvedDbPath}-journal`;
  const walPath = `${resolvedDbPath}-wal`;
  const hasJournal = fs5.existsSync(journalPath);
  const walStat = getFileStatOrZero(walPath);
  const walSize = walStat ? walStat.size : 0;
  const budget = batchBudget ?? { bytesCopiedSoFar: 0 };
  if (!hasJournal && walSize === 0) {
    const fpBefore = buildStatFingerprint(statBefore);
    let roDb = null;
    try {
      roDb = new DatabaseSync(toImmutableSqliteUri(resolvedDbPath), {
        open: true,
        readOnly: true
      });
      const result = queryFn(roDb);
      roDb.close();
      roDb = null;
      const statAfter = getFileStatOrZero(resolvedDbPath);
      const walAfter = getFileStatOrZero(walPath);
      if (statAfter && buildStatFingerprint(statAfter) === fpBefore && (!walAfter || walAfter.size === 0)) {
        return result;
      }
    } catch {
      try {
        roDb?.close();
      } catch {
      }
    }
    const latestStat = getFileStatOrZero(resolvedDbPath) ?? statBefore;
    const latestWal = getFileStatOrZero(walPath);
    return copyHotDbSnapshotAndQuery(resolvedDbPath, walPath, latestWal ? latestWal.size : 0, latestStat.size, budget, queryFn);
  }
  return copyHotDbSnapshotAndQuery(resolvedDbPath, walPath, walSize, statBefore.size, budget, queryFn);
}
function toUint8Array(val) {
  if (val instanceof Uint8Array) {
    return val;
  }
  if (Buffer.isBuffer(val)) {
    return new Uint8Array(val);
  }
  return null;
}
function calibrateSessionFromSqlite(sessionDbPath, batchBudget) {
  const emptyResult = {
    calibrated: false,
    stepThinkingTokens: /* @__PURE__ */ new Map(),
    stepThinkingAlreadyInOutput: /* @__PURE__ */ new Map(),
    stepModels: /* @__PURE__ */ new Map(),
    compactionTokensTotal: 0,
    schemaHealth: getGlobalLsSchemaHealth()
  };
  if (!fs5.existsSync(sessionDbPath)) {
    return emptyResult;
  }
  try {
    return openReadOnlyDatabase(sessionDbPath, (db) => {
      const tablesRows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      const tableNames = new Set(tablesRows.map((r) => String(r.name ?? "")));
      const genByIdx = /* @__PURE__ */ new Map();
      if (tableNames.has("gen_metadata")) {
        const genRows = db.prepare("SELECT idx, data FROM gen_metadata").all();
        for (const row of genRows) {
          if (typeof row.idx !== "number") {
            continue;
          }
          const bytes = toUint8Array(row.data);
          if (!bytes) {
            continue;
          }
          const decoded = decodeGenMetadataBlob(bytes);
          const think = decoded.thinkingTokens ?? 0;
          const outTok = decoded.outputTokens ?? 0;
          const respTok = decoded.responseTokens ?? 0;
          const thinkingAlreadyInOutput = think > 0 && respTok > 0 && outTok >= think + respTok;
          genByIdx.set(row.idx, {
            modelName: decoded.modelName,
            thinkingTokens: decoded.thinkingTokens,
            thinkingAlreadyInOutput
          });
        }
      }
      const stepThinkingTokens = /* @__PURE__ */ new Map();
      const stepThinkingAlreadyInOutput = /* @__PURE__ */ new Map();
      const stepModels = /* @__PURE__ */ new Map();
      let compactionTokensTotal = 0;
      if (tableNames.has("steps")) {
        const stepRows = db.prepare("SELECT idx, step_type, metadata FROM steps WHERE step_type IN (15, 23)").all();
        for (const sRow of stepRows) {
          const stepIdx = typeof sRow.idx === "number" ? sRow.idx : -1;
          const metaBytes = toUint8Array(sRow.metadata);
          if (sRow.step_type === 23 && metaBytes) {
            compactionTokensTotal += decodeCompactionCheckpointTokens(metaBytes);
          } else if (sRow.step_type === 15 && stepIdx >= 0) {
            const linkedGenIdx = metaBytes ? decodeStepGenMetadataIndex(metaBytes) ?? stepIdx : stepIdx;
            const gen = genByIdx.get(linkedGenIdx) ?? genByIdx.get(stepIdx);
            if (gen) {
              if (typeof gen.thinkingTokens === "number" && gen.thinkingTokens > 0) {
                stepThinkingTokens.set(stepIdx, gen.thinkingTokens);
                stepThinkingAlreadyInOutput.set(stepIdx, gen.thinkingAlreadyInOutput);
              }
              if (gen.modelName) {
                stepModels.set(stepIdx, gen.modelName);
              }
            }
          }
        }
      }
      for (const [gIdx, gen] of genByIdx.entries()) {
        if (!stepThinkingTokens.has(gIdx) && typeof gen.thinkingTokens === "number" && gen.thinkingTokens > 0) {
          stepThinkingTokens.set(gIdx, gen.thinkingTokens);
          stepThinkingAlreadyInOutput.set(gIdx, gen.thinkingAlreadyInOutput);
        }
        if (!stepModels.has(gIdx) && gen.modelName) {
          stepModels.set(gIdx, gen.modelName);
        }
      }
      return {
        calibrated: true,
        stepThinkingTokens,
        stepThinkingAlreadyInOutput,
        stepModels,
        compactionTokensTotal,
        schemaHealth: getGlobalLsSchemaHealth()
      };
    }, batchBudget);
  } catch {
    return emptyResult;
  }
}
function readConversationSummariesIndex(summariesDbPath, batchBudget) {
  const parentMap = /* @__PURE__ */ new Map();
  const rootMap = /* @__PURE__ */ new Map();
  const notIdleSet = /* @__PURE__ */ new Set();
  if (!fs5.existsSync(summariesDbPath)) {
    return {
      parentByConversationId: parentMap,
      rootByConversationId: rootMap,
      notFullyIdleConversationIds: notIdleSet
    };
  }
  try {
    openReadOnlyDatabase(summariesDbPath, (db) => {
      const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => String(r.name ?? "")));
      if (tables.has("conversation_parents")) {
        const rows = db.prepare("SELECT conversation_id, parent_id FROM conversation_parents").all();
        for (const r of rows) {
          if (r.conversation_id && r.parent_id) {
            parentMap.set(r.conversation_id, r.parent_id);
          }
        }
      }
      if (tables.has("conversation_summaries")) {
        const cols = new Set(db.prepare("PRAGMA table_info(conversation_summaries)").all().map((c) => String(c.name ?? "")));
        const hasParentCol = cols.has("parent_conversation_id");
        const hasNotIdleCol = cols.has("not_fully_idle");
        const selectCols = [
          "conversation_id",
          ...hasParentCol ? ["parent_conversation_id"] : [],
          ...hasNotIdleCol ? ["not_fully_idle"] : []
        ].join(", ");
        const rows = db.prepare(`SELECT ${selectCols} FROM conversation_summaries`).all();
        for (const r of rows) {
          if (!r.conversation_id) {
            continue;
          }
          if (r.parent_conversation_id && !parentMap.has(r.conversation_id)) {
            parentMap.set(r.conversation_id, r.parent_conversation_id);
          }
          if (r.not_fully_idle) {
            notIdleSet.add(r.conversation_id);
          }
        }
      }
    }, batchBudget);
    for (const childId of parentMap.keys()) {
      let curr = childId;
      const visited = /* @__PURE__ */ new Set([curr]);
      while (parentMap.has(curr)) {
        const next = parentMap.get(curr);
        if (visited.has(next)) {
          break;
        }
        visited.add(next);
        curr = next;
      }
      rootMap.set(childId, curr);
    }
  } catch {
  }
  return {
    parentByConversationId: parentMap,
    rootByConversationId: rootMap,
    notFullyIdleConversationIds: notIdleSet
  };
}

// ../core/dist/local-session-telemetry.js
import fs6 from "node:fs";
import os3 from "node:os";
import path6 from "node:path";
var MAX_TELEMETRY_CONVERSATIONS = 12;
var CATEGORY_MAP = [
  { match: /message|chat|history|user|turn/i, key: "messages", labelZh: "\u6D88\u606F", labelEn: "Messages", colorHex: "#2563EB" },
  { match: /system\s*prompt|instruction|preamble/i, key: "system_prompt", labelZh: "\u7CFB\u7EDF\u63D0\u793A", labelEn: "System Prompt", colorHex: "#EA580C" },
  { match: /system\s*tool|builtin.*tool|tool\s*decl/i, key: "system_tools", labelZh: "\u7CFB\u7EDF\u5DE5\u5177", labelEn: "System Tools", colorHex: "#10B981" },
  { match: /skill/i, key: "skills", labelZh: "\u6280\u80FD", labelEn: "Skills", colorHex: "#78716C" },
  { match: /rule|agents\.md|gemini\.md/i, key: "rules", labelZh: "\u89C4\u5219", labelEn: "Rules", colorHex: "#64748B" },
  { match: /subagent|agent|swarm/i, key: "subagents", labelZh: "\u5B50\u667A\u80FD\u4F53", labelEn: "Subagents", colorHex: "#3B82F6" },
  { match: /plugin/i, key: "plugins", labelZh: "\u63D2\u4EF6", labelEn: "Plugins", colorHex: "#8B5CF6" },
  { match: /mcp/i, key: "mcp_tools", labelZh: "MCP \u5DE5\u5177", labelEn: "MCP Tools", colorHex: "#6B7280" }
];
var FALLBACK_COLORS = [
  "#2563EB",
  "#EA580C",
  "#10B981",
  "#78716C",
  "#64748B",
  "#3B82F6",
  "#8B5CF6",
  "#06B6D4"
];
function localizeCategory(rawLabel, idx) {
  for (const entry of CATEGORY_MAP) {
    if (entry.match.test(rawLabel)) {
      return entry;
    }
  }
  const clean = rawLabel.trim() || `Category ${idx + 1}`;
  return {
    key: `cat_${idx}`,
    labelZh: clean,
    labelEn: clean,
    colorHex: FALLBACK_COLORS[idx % FALLBACK_COLORS.length]
  };
}
function toUint8Array2(val) {
  if (val instanceof Uint8Array)
    return val;
  if (Buffer.isBuffer(val))
    return new Uint8Array(val);
  return null;
}
function listRecentConversationDbs(conversationsDir, preferredConversationId) {
  if (!fs6.existsSync(conversationsDir)) {
    return [];
  }
  const candidates = [];
  const seen = /* @__PURE__ */ new Set();
  try {
    for (const ent of fs6.readdirSync(conversationsDir, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.endsWith(".db"))
        continue;
      const conversationId = ent.name.slice(0, -3);
      if (!conversationId)
        continue;
      const fullPath = path6.join(conversationsDir, ent.name);
      let mtimeMs = 0;
      try {
        const st = fs6.statSync(fullPath);
        mtimeMs = st.mtimeMs;
        const walPath = `${fullPath}-wal`;
        if (fs6.existsSync(walPath)) {
          const wst = fs6.statSync(walPath);
          if (wst.mtimeMs > mtimeMs)
            mtimeMs = wst.mtimeMs;
        }
      } catch {
        continue;
      }
      seen.add(conversationId);
      candidates.push({ conversationId, dbPath: fullPath, mtimeMs });
    }
  } catch {
    return [];
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (preferredConversationId && /^[A-Za-z0-9_-]{8,128}$/.test(preferredConversationId)) {
    const existingIdx = candidates.findIndex((c) => c.conversationId === preferredConversationId);
    if (existingIdx > 0) {
      const [preferred] = candidates.splice(existingIdx, 1);
      if (preferred) {
        candidates.unshift(preferred);
      }
    } else if (existingIdx === -1 && !seen.has(preferredConversationId)) {
      const direct = path6.join(conversationsDir, `${preferredConversationId}.db`);
      if (fs6.existsSync(direct)) {
        candidates.unshift({
          conversationId: preferredConversationId,
          dbPath: direct,
          mtimeMs: Date.now()
        });
      }
    }
  }
  return candidates;
}
function collectSingleConversationTelemetry(target, nowMs, batchBudget) {
  try {
    return openReadOnlyDatabase(target.dbPath, (db) => {
      const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => String(r.name ?? "")));
      let turnsCount = 0;
      let stepsCount = 0;
      if (tables.has("steps")) {
        const stepRows = db.prepare("SELECT step_type FROM steps").all();
        stepsCount = stepRows.length;
        for (const r of stepRows) {
          if (r.step_type === 1)
            turnsCount += 1;
        }
      }
      if (!tables.has("gen_metadata")) {
        return null;
      }
      const genRows = db.prepare("SELECT idx, data FROM gen_metadata ORDER BY idx ASC").all();
      if (genRows.length === 0) {
        return null;
      }
      let actualModel = "unknown";
      let cumulativeTokens = 0;
      let totalCostMicroUsd = 0;
      let totalInputAll = 0;
      let totalCacheReadAll = 0;
      let modelTimeMs = 0;
      let streamOutSum = 0;
      let streamDurSum = 0;
      let peakSpeedTps = 0;
      let latestSpeedTps = null;
      let latestOutputTokens = 0;
      let latestTtftMs = null;
      let firstTokenLatencyMs = null;
      let latestContext = null;
      let latestInputTokens = 0;
      let latestCacheReadTokens = 0;
      const seriesAll = [];
      for (let i = 0; i < genRows.length; i++) {
        const bytes = toUint8Array2(genRows[i]?.data);
        if (!bytes)
          continue;
        const m = decodeFullGenerationMetrics(bytes);
        if (!m)
          continue;
        if (m.modelName && m.modelName !== "unknown") {
          actualModel = m.responseModel || m.modelName;
        }
        const inTok = m.inputTokens;
        const crTok = m.cacheReadTokens;
        const outTok = m.outputTokens;
        const stepTotal = inTok + crTok + outTok;
        cumulativeTokens += stepTotal;
        totalInputAll += inTok + crTok;
        totalCacheReadAll += crTok;
        latestInputTokens = inTok;
        latestCacheReadTokens = crTok;
        latestOutputTokens = outTok;
        if (m.context) {
          latestContext = m.context;
        }
        const priced = priceTokenUsage({
          model: m.modelName,
          usage: {
            inputTokens: inTok,
            outputTokens: outTok,
            cacheReadTokens: crTok,
            thinkingTokens: m.thinkingTokens,
            thinkingAlreadyInOutput: true
          },
          occurredAtMs: nowMs
        });
        totalCostMicroUsd += priced.costMicroUsd;
        const ttft = m.ttftMs;
        const streamMs = m.streamingMs;
        if (ttft !== null) {
          if (firstTokenLatencyMs === null)
            firstTokenLatencyMs = ttft;
          latestTtftMs = ttft;
        }
        const durMs = (ttft ?? 0) + (streamMs ?? 0);
        if (durMs > 0) {
          modelTimeMs += durMs;
        }
        const effectiveOut = Math.max(outTok, m.responseTokens);
        const speedDur = streamMs && streamMs > 100 ? streamMs : durMs;
        let tps = 0;
        if (effectiveOut > 0 && speedDur > 50) {
          tps = Number((effectiveOut * 1e3 / speedDur).toFixed(1));
          if (tps > peakSpeedTps)
            peakSpeedTps = tps;
          latestSpeedTps = tps;
          streamOutSum += effectiveOut;
          streamDurSum += speedDur;
        }
        const stepPromptTotal = inTok + crTok;
        const stepCachePct = stepPromptTotal > 0 ? Number((crTok / stepPromptTotal * 100).toFixed(1)) : 0;
        seriesAll.push({
          index: seriesAll.length + 1,
          tps,
          cacheHitPct: stepCachePct,
          outputTokens: effectiveOut,
          ttftMs: ttft,
          streaming: Boolean(streamMs && streamMs > 0)
        });
      }
      const avgSpeedTps = streamDurSum > 0 ? Number((streamOutSum * 1e3 / streamDurSum).toFixed(1)) : latestSpeedTps;
      const cacheHitPct = totalInputAll > 0 ? Number((totalCacheReadAll / totalInputAll * 100).toFixed(1)) : 0;
      let contextWindow = null;
      if (latestContext && latestContext.maxTokens > 0) {
        const maxTokens = latestContext.maxTokens;
        const usedTokens = Math.min(maxTokens, latestContext.usedTokens);
        const remainingTokens = Math.max(0, maxTokens - usedTokens);
        const usedPct = Number((usedTokens / maxTokens * 100).toFixed(1));
        const remainingPct = Number(Math.max(0, 100 - usedPct).toFixed(1));
        const categories = latestContext.categories.filter((c) => c.tokens > 0).map((c, idx) => {
          const meta = localizeCategory(c.label, idx);
          return {
            key: meta.key,
            labelZh: meta.labelZh,
            labelEn: meta.labelEn,
            colorHex: meta.colorHex,
            tokens: c.tokens,
            pct: Number((c.tokens / maxTokens * 100).toFixed(1))
          };
        });
        const promptSum = latestInputTokens + latestCacheReadTokens;
        const cacheReusePct = promptSum > 0 ? Number((latestCacheReadTokens / promptSum * 100).toFixed(1)) : 0;
        const newInputPct = promptSum > 0 ? Number(Math.max(0, 100 - cacheReusePct).toFixed(1)) : 0;
        contextWindow = {
          usedTokens,
          maxTokens,
          usedPct,
          remainingTokens,
          remainingPct,
          categories,
          cacheReuseTokens: latestCacheReadTokens,
          cacheReusePct,
          newInputTokens: latestInputTokens,
          newInputPct
        };
      }
      return {
        localOnly: true,
        updatedAtMs: nowMs,
        conversationId: target.conversationId,
        actualModel,
        turnsCount: Math.max(1, turnsCount),
        stepsCount: Math.max(stepsCount, genRows.length),
        cumulativeTokens,
        apiReferenceCostUsd: Number((totalCostMicroUsd / 1e6).toFixed(2)),
        avgSpeedTps,
        peakSpeedTps: peakSpeedTps > 0 ? peakSpeedTps : null,
        latestSpeedTps,
        cacheHitPct,
        modelTimeMs,
        toolTimeMs: 0,
        firstTokenLatencyMs,
        latestOutputTokens,
        latestTtftMs,
        recentSeries: seriesAll.slice(-16),
        contextWindow
      };
    }, batchBudget);
  } catch {
    return null;
  }
}
function collectLocalSessionTelemetry(opts) {
  const nowMs = opts?.nowMs ?? Date.now();
  const home = opts?.userHomeDir ?? os3.homedir();
  const limit = Math.max(1, Math.min(24, Math.floor(opts?.maxConversations ?? MAX_TELEMETRY_CONVERSATIONS)));
  const conversationsDir = path6.join(home, ".gemini", "antigravity", "conversations");
  const candidates = listRecentConversationDbs(conversationsDir, opts?.conversationId);
  if (candidates.length === 0) {
    return null;
  }
  const maxScan = Math.max(limit * 2, 24);
  const batchBudget = { bytesCopiedSoFar: 0 };
  const byConversation = {};
  let primary = null;
  let collectedCount = 0;
  for (let i = 0; i < candidates.length && i < maxScan && collectedCount < limit; i++) {
    const candidate = candidates[i];
    const item = collectSingleConversationTelemetry(candidate, nowMs, batchBudget);
    if (!item) {
      continue;
    }
    byConversation[candidate.conversationId] = item;
    if (!primary) {
      primary = item;
    }
    collectedCount += 1;
  }
  if (!primary) {
    return null;
  }
  return {
    ...primary,
    byConversation
  };
}
function saveLocalSessionTelemetry(pluginDataDir, telemetry) {
  const outPath = path6.join(pluginDataDir, "local-session-telemetry.json");
  atomicWriteFileSync(outPath, JSON.stringify(telemetry, null, 2));
}
function readLocalSessionTelemetry(pluginDataDir) {
  const outPath = path6.join(pluginDataDir, "local-session-telemetry.json");
  if (!fs6.existsSync(outPath))
    return null;
  try {
    return JSON.parse(fs6.readFileSync(outPath, "utf8"));
  } catch {
    return null;
  }
}

// ../core/dist/ls-client.js
import { spawn } from "node:child_process";
import fs7 from "node:fs";
import os4 from "node:os";
import path7 from "node:path";
function resolveAntigravityRootDir(opts) {
  const home = opts?.userHomeDir ?? os4.homedir();
  return path7.join(home, ".gemini", "antigravity");
}
function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}
function normalizeLsBaseUrl(rawAddr) {
  const trimmed = rawAddr.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}
async function checkHealthz(baseUrl, fetchFn, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchFn(`${baseUrl}/healthz`, {
      method: "GET",
      signal: ctrl.signal
    });
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
async function discoverLocalLanguageServer(opts) {
  const env = opts?.env ?? process.env;
  const fetchFn = opts?.fetchImpl ?? globalThis.fetch;
  const healthTimeoutMs = opts?.healthTimeoutMs ?? 200;
  if (env.ANTIGRAVITY_LS_ADDRESS && env.ANTIGRAVITY_CSRF_TOKEN) {
    const baseUrl = normalizeLsBaseUrl(env.ANTIGRAVITY_LS_ADDRESS);
    if (await checkHealthz(baseUrl, fetchFn, healthTimeoutMs)) {
      return {
        baseUrl,
        csrfToken: env.ANTIGRAVITY_CSRF_TOKEN.trim(),
        lsVersion: env.ANTIGRAVITY_LS_VERSION?.trim() ?? null,
        pid: null,
        source: "env"
      };
    }
  }
  const daemonDir = path7.join(resolveAntigravityRootDir(opts), "daemon");
  if (!fs7.existsSync(daemonDir)) {
    return null;
  }
  let hubFiles = [];
  try {
    hubFiles = fs7.readdirSync(daemonDir).filter((name) => /^hub_\d+\.json$/i.test(name)).map((name) => {
      const fullPath = path7.join(daemonDir, name);
      const stat = fs7.statSync(fullPath);
      return { fullPath, mtimeMs: stat.mtimeMs };
    }).sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return null;
  }
  for (const hf of hubFiles) {
    try {
      const parsed = JSON.parse(fs7.readFileSync(hf.fullPath, "utf8"));
      if (typeof parsed.pid !== "number" || typeof parsed.httpPort !== "number" || typeof parsed.csrfToken !== "string" || !parsed.csrfToken) {
        continue;
      }
      if (!isPidAlive(parsed.pid)) {
        continue;
      }
      const baseUrl = `http://127.0.0.1:${parsed.httpPort}`;
      if (await checkHealthz(baseUrl, fetchFn, healthTimeoutMs)) {
        return {
          baseUrl,
          csrfToken: parsed.csrfToken,
          lsVersion: typeof parsed.lsVersion === "string" ? parsed.lsVersion : null,
          pid: parsed.pid,
          source: "daemon_hub"
        };
      }
    } catch {
    }
  }
  return null;
}
function resolveAgyCliExecutable(opts) {
  const env = opts?.env ?? process.env;
  const home = opts?.userHomeDir ?? os4.homedir();
  const localAppData = opts?.localAppDataDir ?? env.LOCALAPPDATA ?? path7.join(home, "AppData", "Local");
  const binName = process.platform === "win32" ? "agy.exe" : "agy";
  const candidates = [];
  if (env.PATH) {
    for (const dir of env.PATH.split(path7.delimiter)) {
      const trimmed = dir.trim();
      if (trimmed) {
        candidates.push(path7.join(trimmed, binName));
      }
    }
  }
  candidates.push(path7.join(localAppData, "agy", "bin", binName));
  candidates.push(path7.join(home, ".gemini", "antigravity-cli", binName));
  for (const cand of candidates) {
    try {
      if (fs7.existsSync(cand) && fs7.statSync(cand).isFile()) {
        return cand;
      }
    } catch {
    }
  }
  return null;
}
var AGY_CLI_MAX_OUTPUT_BYTES = 256 * 1024;
async function probeQuotaViaAgyCli(opts) {
  const exe = opts?.cliExecutableOverride ?? resolveAgyCliExecutable(opts);
  if (!exe) {
    return null;
  }
  const sanitizedEnv = { ...opts?.env ?? process.env };
  delete sanitizedEnv.GEMINI_API_KEY;
  delete sanitizedEnv.GOOGLE_GEMINI_BASE_URL;
  return new Promise((resolve) => {
    const child = spawn(exe, ["usage", "--json"], {
      shell: false,
      windowsHide: true,
      env: sanitizedEnv,
      stdio: ["ignore", "pipe", "ignore"]
    });
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const finish = (val) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(val);
      }
    };
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
      }
      finish(null);
    }, opts?.timeoutMs ?? 12e3);
    child.stdout?.on("data", (chunk) => {
      totalBytes += chunk.byteLength;
      if (totalBytes > AGY_CLI_MAX_OUTPUT_BYTES) {
        try {
          child.kill();
        } catch {
        }
        finish(null);
        return;
      }
      chunks.push(chunk);
    });
    child.on("error", () => finish(null));
    child.on("close", (code) => {
      if (code !== 0 || settled) {
        finish(null);
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        const parsed = JSON.parse(text);
        finish(normalizeOfficialQuotaBuckets(parsed));
      } catch {
        finish(null);
      }
    });
  });
}
async function callConnectJsonRpc(params) {
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), params.timeoutMs ?? 500);
  try {
    const res = await fetchFn(`${params.conn.baseUrl}${params.servicePath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        [params.csrfHeaderName]: params.conn.csrfToken
      },
      body: JSON.stringify(params.body ?? {}),
      signal: ctrl.signal
    });
    if (!res.ok) {
      throw new Error(`Connect RPC ${params.servicePath} returned HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
async function retrieveUserQuotaSummary(conn, opts) {
  const raw = await callConnectJsonRpc({
    conn,
    servicePath: "/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary",
    csrfHeaderName: "x-codeium-csrf-token",
    fetchImpl: opts?.fetchImpl,
    timeoutMs: opts?.rpcTimeoutMs ?? 500
  });
  return normalizeOfficialQuotaBuckets(raw, opts?.nowMs);
}
async function readAppStorageAccountFingerprint(opts) {
  const env = opts?.env ?? process.env;
  const home = opts?.userHomeDir ?? os4.homedir();
  const appData = opts?.appDataDir ?? env.APPDATA ?? path7.join(home, "AppData", "Roaming");
  const storagePath = path7.join(appData, "Antigravity", "app_storage.json");
  if (!fs7.existsSync(storagePath)) {
    return null;
  }
  try {
    const parsed = JSON.parse(fs7.readFileSync(storagePath, "utf8"));
    const rawUser = (typeof parsed["agy.onboarding.lastLoginUsername"] === "string" ? parsed["agy.onboarding.lastLoginUsername"] : null) ?? (typeof parsed["jetski.onboarding.lastLoginUsername"] === "string" ? parsed["jetski.onboarding.lastLoginUsername"] : null);
    if (!rawUser || !rawUser.includes("@")) {
      return null;
    }
    const buf = Buffer.from(`agy-fc-local-fp-v1:${rawUser.trim().toLowerCase()}`, "utf8");
    try {
      return await sha256Hex(new Uint8Array(buf));
    } finally {
      zeroizeBytes(buf);
    }
  } catch {
    return null;
  }
}
async function getUserStatusAndBlindIdentity(conn, params) {
  const raw = await callConnectJsonRpc({
    conn,
    servicePath: "/exa.language_server_pb.LanguageServerService/GetUserStatus",
    csrfHeaderName: "x-codeium-csrf-token",
    fetchImpl: params?.lsOptions?.fetchImpl,
    timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 500
  });
  const us = raw.userStatus;
  const credits = {
    userTierId: us?.userTier?.id ?? null,
    userTierName: us?.userTier?.name ?? null,
    availablePromptCredits: typeof us?.planStatus?.availablePromptCredits === "number" ? us.planStatus.availablePromptCredits : null,
    availableFlowCredits: null,
    monthlyPromptCredits: typeof us?.planStatus?.planInfo?.monthlyPromptCredits === "number" ? us.planStatus.planInfo.monthlyPromptCredits : null,
    monthlyFlowCredits: null
  };
  const modelCount = Array.isArray(us?.cascadeModelConfigData?.clientModelConfigs) ? us.cascadeModelConfigData.clientModelConfigs.length : 0;
  const storageConfirmedFingerprint = await readAppStorageAccountFingerprint(params?.lsOptions);
  if (!us?.email || typeof us.email !== "string" || !us.email.includes("@")) {
    return {
      signedIn: false,
      accountBlindId: null,
      localIdentityFingerprint: null,
      storageConfirmedFingerprint,
      storageUnverified: storageConfirmedFingerprint === null,
      isPreRegisteredPersonalBypass: false,
      credits,
      modelCount
    };
  }
  const fpBuf = Buffer.from(`agy-fc-local-fp-v1:${us.email.trim().toLowerCase()}`, "utf8");
  let localIdentityFingerprint;
  try {
    localIdentityFingerprint = await sha256Hex(new Uint8Array(fpBuf));
  } finally {
    zeroizeBytes(fpBuf);
  }
  const accountBlindId = params?.kBlind ? await computeAccountBlindId(params.kBlind, us.email) : localIdentityFingerprint;
  const personalSet = new Set((params?.personalAccountBlindIds ?? []).map((id) => id.toLowerCase()));
  const isPreRegisteredPersonalBypass = personalSet.has(accountBlindId.toLowerCase()) || personalSet.has(localIdentityFingerprint.toLowerCase());
  if (params?.onLocalIdentityResolved) {
    try {
      params.onLocalIdentityResolved({
        email: us.email.trim().toLowerCase(),
        displayName: typeof us.name === "string" && us.name.trim().length > 0 ? us.name.trim() : null
      });
    } catch {
    }
  }
  return {
    signedIn: true,
    accountBlindId,
    localIdentityFingerprint,
    storageConfirmedFingerprint,
    storageUnverified: storageConfirmedFingerprint === null,
    isPreRegisteredPersonalBypass,
    credits,
    modelCount
  };
}
function scanSwarmMembersJsonFiles(brainDir, parentMap) {
  const discoveredChildIds = /* @__PURE__ */ new Set();
  const parentMtimeById = /* @__PURE__ */ new Map();
  if (!fs7.existsSync(brainDir)) {
    return { discoveredChildIds, parentMtimeById };
  }
  try {
    const entries = fs7.readdirSync(brainDir, { withFileTypes: true }).filter((ent) => ent.isDirectory() && !ent.isSymbolicLink()).map((ent) => {
      const dirPath = path7.join(brainDir, ent.name);
      let mtimeMs = 0;
      try {
        mtimeMs = fs7.statSync(dirPath).mtimeMs;
      } catch {
        mtimeMs = 0;
      }
      return { name: ent.name, mtimeMs };
    }).sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const ent of entries) {
      const rootConvId = ent.name;
      parentMtimeById.set(rootConvId, ent.mtimeMs);
      const membersPath = path7.join(brainDir, rootConvId, ".system_generated", "swarm", "members.json");
      if (!fs7.existsSync(membersPath)) {
        continue;
      }
      try {
        const membersStat = fs7.statSync(membersPath);
        if (membersStat.mtimeMs > ent.mtimeMs) {
          parentMtimeById.set(rootConvId, membersStat.mtimeMs);
        }
        const parsed = JSON.parse(fs7.readFileSync(membersPath, "utf8"));
        const list = Array.isArray(parsed) ? parsed : parsed.members ?? [];
        for (const m of list) {
          const childId = m.conversationId ?? m.sessionId ?? m.id;
          if (childId && childId !== rootConvId) {
            parentMap.set(childId, rootConvId);
            discoveredChildIds.add(childId);
          }
        }
      } catch {
      }
    }
  } catch {
  }
  return { discoveredChildIds, parentMtimeById };
}
function isPresenceLockAlive(lockPath, fileName, nowMs) {
  try {
    const stat = fs7.statSync(lockPath);
    let pid = null;
    if (stat.size > 0 && stat.size <= 4096) {
      const content = fs7.readFileSync(lockPath, "utf8").trim();
      if (/^\d{1,10}$/.test(content)) {
        pid = Number.parseInt(content, 10);
      } else if (content.startsWith("{")) {
        try {
          const obj = JSON.parse(content);
          if (typeof obj.pid === "number" && Number.isInteger(obj.pid) && obj.pid > 0) {
            pid = obj.pid;
          }
        } catch {
        }
      }
    }
    if (pid === null) {
      const nameMatch = fileName.match(/(?:^|[_-])(\d{1,10})\.lock$/i);
      if (nameMatch?.[1]) {
        pid = Number.parseInt(nameMatch[1], 10);
      }
    }
    if (pid !== null) {
      return isPidAlive(pid);
    }
    return nowMs - stat.mtimeMs < 24 * 36e5;
  } catch {
    return false;
  }
}
async function inspectActiveConversationsAndSwarmTree(params) {
  const agyRoot = resolveAntigravityRootDir(params?.lsOptions);
  const brainDir = path7.join(agyRoot, "brain");
  const presenceDir = path7.join(agyRoot, "presence");
  const summariesDbPath = path7.join(agyRoot, "conversation_summaries.db");
  const summariesSnap = readConversationSummariesIndex(summariesDbPath);
  const parentMap = new Map(summariesSnap.parentByConversationId);
  const { discoveredChildIds: swarmChildIds, parentMtimeById } = scanSwarmMembersJsonFiles(brainDir, parentMap);
  const activeTopIds = /* @__PURE__ */ new Set();
  const activeChildIds = /* @__PURE__ */ new Set();
  const checkedIds = /* @__PURE__ */ new Set();
  let lsReachable = false;
  const isRunningState = (runState) => runState === "RUN_STATE_RUNNING" || runState === "RUN_STATE_CANCELLING";
  const resolvedConn = params?.conn !== void 0 ? params.conn : await discoverLocalLanguageServer(params?.lsOptions);
  if (resolvedConn) {
    try {
      const topRes = await callConnectJsonRpc({
        conn: resolvedConn,
        servicePath: "/product.v1.ConversationService/ListConversations",
        csrfHeaderName: "x-antigravity-csrf-token",
        body: {},
        fetchImpl: params?.lsOptions?.fetchImpl,
        timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 500
      });
      lsReachable = true;
      const potentialParents = /* @__PURE__ */ new Set();
      for (const c of topRes.conversations ?? []) {
        const cid = c.conversationId ?? c.id;
        if (!cid) {
          continue;
        }
        checkedIds.add(cid);
        if (c.metadata?.parentConversationId) {
          parentMap.set(cid, c.metadata.parentConversationId);
        }
        if (isRunningState(c.state?.runState)) {
          if (c.metadata?.parentConversationId) {
            activeChildIds.add(cid);
          } else {
            activeTopIds.add(cid);
            potentialParents.add(cid);
          }
        }
      }
      for (const [, pId] of parentMap.entries()) {
        potentialParents.add(pId);
      }
      const parentsToQuery = [...potentialParents].sort((a, b) => {
        const aAct = activeTopIds.has(a) ? 1 : 0;
        const bAct = activeTopIds.has(b) ? 1 : 0;
        if (bAct !== aAct)
          return bAct - aAct;
        return (parentMtimeById.get(b) ?? 0) - (parentMtimeById.get(a) ?? 0);
      }).slice(0, 16);
      for (const parentConversationId of parentsToQuery) {
        try {
          const childRes = await callConnectJsonRpc({
            conn: resolvedConn,
            servicePath: "/product.v1.ConversationService/ListConversations",
            csrfHeaderName: "x-antigravity-csrf-token",
            body: { parentConversationId },
            fetchImpl: params?.lsOptions?.fetchImpl,
            timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 400
          });
          for (const child of childRes.conversations ?? []) {
            const childId = child.conversationId ?? child.id;
            if (!childId) {
              continue;
            }
            checkedIds.add(childId);
            parentMap.set(childId, child.metadata?.parentConversationId ?? parentConversationId);
            if (isRunningState(child.state?.runState)) {
              activeChildIds.add(childId);
            }
          }
        } catch {
        }
      }
      const uncheckedCandidates = [
        ...swarmChildIds,
        ...summariesSnap.notFullyIdleConversationIds
      ].filter((id) => !checkedIds.has(id)).sort((a, b) => {
        const aParent = parentMap.get(a) ?? a;
        const bParent = parentMap.get(b) ?? b;
        return (parentMtimeById.get(bParent) ?? 0) - (parentMtimeById.get(aParent) ?? 0);
      }).slice(0, 16);
      for (const candidateId of uncheckedCandidates) {
        try {
          const single = await callConnectJsonRpc({
            conn: resolvedConn,
            servicePath: "/product.v1.ConversationService/GetConversation",
            csrfHeaderName: "x-antigravity-csrf-token",
            body: { conversationId: candidateId },
            fetchImpl: params?.lsOptions?.fetchImpl,
            timeoutMs: params?.lsOptions?.rpcTimeoutMs ?? 400
          });
          const conv = single.conversation;
          if (conv && isRunningState(conv.state?.runState)) {
            if (parentMap.has(candidateId) || conv.metadata?.parentConversationId) {
              activeChildIds.add(candidateId);
            } else {
              activeTopIds.add(candidateId);
            }
          }
        } catch {
        }
      }
    } catch {
      lsReachable = false;
    }
  }
  for (const notIdleId of summariesSnap.notFullyIdleConversationIds) {
    if (!checkedIds.has(notIdleId)) {
      if (parentMap.has(notIdleId)) {
        activeChildIds.add(notIdleId);
      } else {
        activeTopIds.add(notIdleId);
      }
    }
  }
  const nowMs = Date.now();
  const activePresenceLockFiles = [];
  if (fs7.existsSync(presenceDir)) {
    try {
      for (const name of fs7.readdirSync(presenceDir)) {
        if (name.toLowerCase().endsWith(".lock")) {
          const fullLockPath = path7.join(presenceDir, name);
          if (isPresenceLockAlive(fullLockPath, name, nowMs)) {
            activePresenceLockFiles.push(name);
          }
        }
      }
    } catch {
    }
  }
  const rootMap = /* @__PURE__ */ new Map();
  for (const childId of parentMap.keys()) {
    let curr = childId;
    const seen = /* @__PURE__ */ new Set([curr]);
    while (parentMap.has(curr)) {
      const p = parentMap.get(curr);
      if (seen.has(p)) {
        break;
      }
      seen.add(p);
      curr = p;
    }
    rootMap.set(childId, curr);
  }
  return {
    lsReachable,
    activeTopConversationIds: [...activeTopIds],
    activeChildConversationIds: [...activeChildIds],
    activePresenceLockFiles,
    rootByConversationId: rootMap
  };
}

// ../core/dist/transcript-scanner.js
import { createHash } from "node:crypto";
import fs8 from "node:fs";
import path8 from "node:path";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
var LOCAL_ROLLUP_RETENTION_MS = 90 * 24 * 60 * 60 * 1e3;
var SYNCED_QUEUE_RETENTION_MS = 14 * 24 * 60 * 60 * 1e3;
var HEAD_HASH_BYTES = 4096;
function fastSha256Hex(input) {
  return createHash("sha256").update(input).digest("hex");
}
function canonicalPathHash(filePath) {
  const norm = path8.resolve(filePath).replace(/\\/g, "/").toLowerCase();
  return fastSha256Hex(norm);
}
function inferSessionIdFromTranscriptPath(transcriptPath) {
  const normalized = transcriptPath.replace(/\\/g, "/");
  const brainMatch = normalized.match(/\/brain\/([^/]+)\//i);
  if (brainMatch?.[1]) {
    return brainMatch[1];
  }
  return path8.basename(path8.dirname(transcriptPath));
}
function extractModelSelectionFromUserInput(row) {
  if (typeof row.model === "string" && row.model.trim().length > 0) {
    const m = row.model.trim();
    if (m.toLowerCase() !== "auto" && m.toLowerCase() !== "unknown") {
      return m;
    }
  }
  const textCandidates = [row.content, row.text, row.system_note];
  for (const cand of textCandidates) {
    if (typeof cand !== "string" || !cand.includes("Model Selection")) {
      continue;
    }
    const match = cand.match(/Model Selection[^\r\n]*?(?:\bto\s+|:\s*)["'`]?([A-Za-z0-9][A-Za-z0-9._:/-]{1,96})["'`]?/i);
    if (match?.[1]) {
      return match[1].replace(/[.,;]+$/, "");
    }
  }
  return null;
}
function toNonNegInt(v) {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
    return Math.trunc(v);
  }
  return 0;
}
function parseTimestampMs(raw, fallbackMs) {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw < 1e10 ? Math.trunc(raw * 1e3) : Math.trunc(raw);
  }
  if (typeof raw === "string" && raw.trim().length > 0) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallbackMs;
}
var LocalStateDatabase = class {
  dbPath;
  db;
  constructor(pluginDataDir) {
    ensureDirSync(pluginDataDir);
    this.dbPath = path8.join(pluginDataDir, "local-state.db");
    this.db = new DatabaseSync2(this.dbPath, { open: true });
    this.initSchema();
  }
  initSchema() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      PRAGMA busy_timeout = 2500;

      CREATE TABLE IF NOT EXISTS scanner_checkpoints (
        path_hash                TEXT PRIMARY KEY,
        transcript_path          TEXT NOT NULL,
        session_id               TEXT NOT NULL,
        root_session_id          TEXT,
        file_len                 INTEGER NOT NULL DEFAULT 0,
        mtime_ms                 INTEGER NOT NULL DEFAULT 0,
        head_sha256              TEXT NOT NULL DEFAULT '',
        safe_newline_offset      INTEGER NOT NULL DEFAULT 0,
        current_inherited_model  TEXT NOT NULL DEFAULT 'unknown',
        step_digests_json        TEXT NOT NULL DEFAULT '{}'
      );

      CREATE TABLE IF NOT EXISTS account_timeline (
        id                       INTEGER PRIMARY KEY AUTOINCREMENT,
        account_blind_id         TEXT NOT NULL,
        since_ms                 INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_account_timeline_since
        ON account_timeline (since_ms DESC, id DESC);

      CREATE TABLE IF NOT EXISTS outbound_events_queue (
        event_id                 TEXT PRIMARY KEY,
        account_blind_id         TEXT NOT NULL,
        bucket_id                TEXT NOT NULL,
        occurred_minute_ms       INTEGER NOT NULL,
        payload_json             TEXT NOT NULL,
        payload_hash             TEXT NOT NULL,
        synced_hash              TEXT,
        retry_count              INTEGER NOT NULL DEFAULT 0,
        next_retry_at_ms         INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_outbound_pending
        ON outbound_events_queue (next_retry_at_ms ASC);

      CREATE TABLE IF NOT EXISTS local_hourly_rollups (
        hour_key_ms              INTEGER NOT NULL,
        account_blind_id         TEXT NOT NULL,
        root_session_key         TEXT NOT NULL,
        bucket_id                TEXT NOT NULL,
        model_normalized         TEXT NOT NULL,
        steps_count              INTEGER NOT NULL DEFAULT 0,
        input_tokens             INTEGER NOT NULL DEFAULT 0,
        output_tokens            INTEGER NOT NULL DEFAULT 0,
        cache_read_tokens        INTEGER NOT NULL DEFAULT 0,
        cache_write_tokens       INTEGER NOT NULL DEFAULT 0,
        thinking_tokens          INTEGER NOT NULL DEFAULT 0,
        compaction_tokens        INTEGER NOT NULL DEFAULT 0,
        total_tokens             INTEGER NOT NULL DEFAULT 0,
        cost_micro_usd           INTEGER NOT NULL DEFAULT 0,
        provisional_count        INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized)
      );

      CREATE TABLE IF NOT EXISTS local_quota_checkpoints (
        bucket_id                TEXT PRIMARY KEY,
        remaining_ppm            INTEGER NOT NULL,
        reset_at_ms              INTEGER,
        sampled_at_ms            INTEGER NOT NULL,
        cumulative_steps         INTEGER NOT NULL DEFAULT 0,
        cumulative_cost_micro_usd INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS local_quota_samples (
        id                       INTEGER PRIMARY KEY AUTOINCREMENT,
        bucket_id                TEXT NOT NULL,
        sampled_at_ms            INTEGER NOT NULL,
        remaining_ppm            INTEGER NOT NULL,
        reset_at_ms              INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_local_quota_samples_bucket_time
        ON local_quota_samples (bucket_id, sampled_at_ms DESC);
    `);
    try {
      const cols = new Set(this.db.prepare("PRAGMA table_info(scanner_checkpoints)").all().map((c) => String(c.name ?? "")));
      if (!cols.has("compaction_tokens_recorded")) {
        this.db.exec("ALTER TABLE scanner_checkpoints ADD COLUMN compaction_tokens_recorded INTEGER NOT NULL DEFAULT 0;");
      }
    } catch {
    }
  }
  close() {
    this.db.close();
  }
  /**
   * Appends a new `(account_blind_id | 'local_bypass', since_ms)` transition to `account_timeline`
   * only when the active account actually changed.
   */
  recordAccountTimelineTransition(accountBlindIdOrBypass, sinceMs = Date.now()) {
    const latest = this.db.prepare("SELECT account_blind_id, since_ms FROM account_timeline ORDER BY since_ms DESC, id DESC LIMIT 1").get();
    if (latest?.account_blind_id === accountBlindIdOrBypass) {
      return;
    }
    this.db.prepare("INSERT INTO account_timeline (account_blind_id, since_ms) VALUES (?, ?)").run(accountBlindIdOrBypass, Math.trunc(sinceMs));
  }
  resolveAccountAtTimestamp(occurredAtMs, fallbackAccountOrBypass) {
    const row = this.db.prepare("SELECT account_blind_id FROM account_timeline WHERE since_ms <= ? ORDER BY since_ms DESC, id DESC LIMIT 1").get(Math.trunc(occurredAtMs));
    return row?.account_blind_id ?? fallbackAccountOrBypass;
  }
  preloadCheckpointFastIndex() {
    const rows = this.db.prepare("SELECT path_hash, file_len, mtime_ms, safe_newline_offset FROM scanner_checkpoints").all();
    const map = /* @__PURE__ */ new Map();
    for (const r of rows) {
      map.set(r.path_hash, {
        fileLen: r.file_len,
        mtimeMs: r.mtime_ms,
        safeNewlineOffset: r.safe_newline_offset
      });
    }
    return map;
  }
  dequeuePendingOutboundEvents(params) {
    const nowMs = Math.trunc(params?.nowMs ?? Date.now());
    const limit = Math.max(1, Math.min(100, params?.limit ?? 100));
    const rows = params?.accountBlindId ? this.db.prepare(`SELECT event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash, retry_count
             FROM outbound_events_queue
             WHERE account_blind_id = ?
               AND (synced_hash IS NULL OR synced_hash != payload_hash)
               AND next_retry_at_ms <= ?
             ORDER BY occurred_minute_ms ASC
             LIMIT ?`).all(params.accountBlindId, nowMs, limit) : this.db.prepare(`SELECT event_id, account_blind_id, bucket_id, occurred_minute_ms, payload_json, payload_hash, retry_count
             FROM outbound_events_queue
             WHERE (synced_hash IS NULL OR synced_hash != payload_hash)
               AND next_retry_at_ms <= ?
             ORDER BY occurred_minute_ms ASC
             LIMIT ?`).all(nowMs, limit);
    const out = [];
    for (const r of rows) {
      const parsed = OutboundUsageEventSchema.parse(JSON.parse(r.payload_json));
      out.push({
        eventId: r.event_id,
        accountBlindId: r.account_blind_id,
        bucketId: r.bucket_id,
        occurredMinuteMs: r.occurred_minute_ms,
        event: parsed,
        payloadHash: r.payload_hash,
        retryCount: r.retry_count
      });
    }
    return out;
  }
  markBatchSynced(sentBatch) {
    const stmt = this.db.prepare(`UPDATE outbound_events_queue
       SET synced_hash = ?, retry_count = 0, next_retry_at_ms = 0
       WHERE event_id = ? AND payload_hash = ?`);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const item of sentBatch) {
        stmt.run(item.payloadHash, item.eventId, item.payloadHash);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  /**
   * Exponential backoff (`30s -> 60s -> 120s -> ... -> 1800s max`, `audit/01` §1.2) on transient sync errors.
   */
  markBatchRetryBackoff(sentBatch, nowMs = Date.now()) {
    const stmt = this.db.prepare(`UPDATE outbound_events_queue
       SET retry_count = ?, next_retry_at_ms = ?
       WHERE event_id = ?`);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const item of sentBatch) {
        const nextCount = item.retryCount + 1;
        const delaySec = Math.min(1800, 30 * Math.pow(2, item.retryCount));
        stmt.run(nextCount, Math.trunc(nowMs + delaySec * 1e3), item.eventId);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  /**
   * Marks specific `eventId` rows as permanently acknowledged/dropped (e.g. `droppedRestricted` from Hub, `B-14a`).
   */
  markEventIdsDropped(eventIds) {
    if (eventIds.length === 0)
      return;
    const stmt = this.db.prepare(`UPDATE outbound_events_queue
       SET synced_hash = payload_hash, retry_count = 0, next_retry_at_ms = 0
       WHERE event_id = ?`);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const eid of eventIds) {
        stmt.run(eid);
      }
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
  countPendingOutboundEvents(accountBlindId) {
    const row = accountBlindId ? this.db.prepare(`SELECT COUNT(*) AS cnt
             FROM outbound_events_queue
             WHERE account_blind_id = ?
               AND (synced_hash IS NULL OR synced_hash != payload_hash)`).get(accountBlindId) : this.db.prepare(`SELECT COUNT(*) AS cnt
             FROM outbound_events_queue
             WHERE synced_hash IS NULL OR synced_hash != payload_hash`).get();
    return Number(row?.cnt ?? 0);
  }
  pruneSyncedOutboundQueue(nowMs = Date.now(), retentionMs = SYNCED_QUEUE_RETENTION_MS) {
    const cutoff = Math.trunc(nowMs - retentionMs);
    this.db.prepare(`DELETE FROM outbound_events_queue
         WHERE synced_hash IS NOT NULL
           AND synced_hash = payload_hash
           AND occurred_minute_ms < ?`).run(cutoff);
  }
  getQuotaCheckpoint(bucketId) {
    const row = this.db.prepare(`SELECT bucket_id, remaining_ppm, reset_at_ms, sampled_at_ms, cumulative_steps, cumulative_cost_micro_usd
         FROM local_quota_checkpoints WHERE bucket_id = ?`).get(bucketId);
    if (!row)
      return null;
    return {
      bucketId: row.bucket_id,
      remainingPpm: Number(row.remaining_ppm),
      resetAtMs: row.reset_at_ms === null ? null : Number(row.reset_at_ms),
      sampledAtMs: Number(row.sampled_at_ms),
      cumulativeSteps: Number(row.cumulative_steps),
      cumulativeCostMicroUsd: Number(row.cumulative_cost_micro_usd)
    };
  }
  upsertQuotaCheckpoint(rec) {
    this.db.prepare(`INSERT INTO local_quota_checkpoints (
           bucket_id, remaining_ppm, reset_at_ms, sampled_at_ms, cumulative_steps, cumulative_cost_micro_usd
         ) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(bucket_id) DO UPDATE SET
           remaining_ppm = excluded.remaining_ppm,
           reset_at_ms = excluded.reset_at_ms,
           sampled_at_ms = excluded.sampled_at_ms,
           cumulative_steps = excluded.cumulative_steps,
           cumulative_cost_micro_usd = excluded.cumulative_cost_micro_usd`).run(rec.bucketId, Math.trunc(rec.remainingPpm), rec.resetAtMs === null ? null : Math.trunc(rec.resetAtMs), Math.trunc(rec.sampledAtMs), Math.trunc(rec.cumulativeSteps), Math.trunc(rec.cumulativeCostMicroUsd));
  }
  recordQuotaSamplePoint(point) {
    this.db.prepare(`INSERT INTO local_quota_samples (bucket_id, sampled_at_ms, remaining_ppm, reset_at_ms)
         VALUES (?, ?, ?, ?)`).run(point.bucketId, Math.trunc(point.sampledAtMs), Math.trunc(point.remainingPpm), point.resetAtMs === null ? null : Math.trunc(point.resetAtMs));
    const pruneCutoff = Math.trunc(point.sampledAtMs - 48 * 36e5);
    this.db.prepare("DELETE FROM local_quota_samples WHERE sampled_at_ms < ?").run(pruneCutoff);
  }
  queryRecentQuotaSamples(bucketId, sinceMs, limit = 120) {
    const rows = this.db.prepare(`SELECT bucket_id, sampled_at_ms, remaining_ppm, reset_at_ms
         FROM local_quota_samples
         WHERE bucket_id = ? AND sampled_at_ms >= ?
         ORDER BY sampled_at_ms ASC
         LIMIT ?`).all(bucketId, Math.trunc(sinceMs), Math.max(1, Math.min(500, limit)));
    return rows.map((r) => ({
      bucketId: r.bucket_id,
      sampledAtMs: Number(r.sampled_at_ms),
      remainingPpm: Number(r.remaining_ppm),
      resetAtMs: r.reset_at_ms === null ? null : Number(r.reset_at_ms)
    }));
  }
  queryBucketLocalCumulativeTotals(bucketId, accountBlindId) {
    const baseGroup = bucketId.startsWith("gemini") ? "gemini-5h" : bucketId.startsWith("argon") ? "argon-5h" : bucketId.startsWith("3p") ? "3p-5h" : bucketId;
    const row = accountBlindId ? this.db.prepare(`SELECT COALESCE(SUM(steps_count), 0) AS steps, COALESCE(SUM(cost_micro_usd), 0) AS cost
             FROM local_hourly_rollups
             WHERE account_blind_id = ? AND (bucket_id = ? OR bucket_id = ?)`).get(accountBlindId, bucketId, baseGroup) : this.db.prepare(`SELECT COALESCE(SUM(steps_count), 0) AS steps, COALESCE(SUM(cost_micro_usd), 0) AS cost
             FROM local_hourly_rollups
             WHERE bucket_id = ? OR bucket_id = ?`).get(bucketId, baseGroup);
    return {
      stepsCount: Number(row?.steps ?? 0),
      costMicroUsd: Number(row?.cost ?? 0)
    };
  }
  /**
   * Locally reprices previously `provisional_priced` checkpoint steps when official prices arrive (`D-05` / `B-44`),
   * updating `local_hourly_rollups` deltas and re-enqueuing amended `outbound_events_queue` events cleanly.
   */
  async repriceProvisionalRecords(params) {
    const cpRows = this.db.prepare(`SELECT path_hash, session_id, root_session_id, step_digests_json
         FROM scanner_checkpoints
         WHERE step_digests_json LIKE '%"isProvisional":1%'`).all();
    let repricedStepsCount = 0;
    let updatedQueueEvents = 0;
    const updateCpStmt = this.db.prepare("UPDATE scanner_checkpoints SET step_digests_json = ? WHERE path_hash = ?");
    const updateRollupStmt = this.db.prepare(`
      UPDATE local_hourly_rollups
      SET cost_micro_usd = MAX(0, cost_micro_usd + ?),
          provisional_count = MAX(0, provisional_count + ?)
      WHERE hour_key_ms = ? AND account_blind_id = ? AND root_session_key = ? AND bucket_id = ? AND model_normalized = ?
    `);
    const upsertQueueStmt = this.db.prepare(`
      INSERT INTO outbound_events_queue (
        event_id, account_blind_id, bucket_id, occurred_minute_ms,
        payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)
      ON CONFLICT(event_id) DO UPDATE SET
        payload_json = excluded.payload_json,
        payload_hash = excluded.payload_hash,
        retry_count = 0,
        next_retry_at_ms = 0
    `);
    for (const cp of cpRows) {
      let digests;
      try {
        digests = JSON.parse(cp.step_digests_json);
      } catch {
        continue;
      }
      const rootSessionKey = await computePseudonymousSessionKey(params.devicePseudonymKey, cp.root_session_id ?? cp.session_id);
      let changed = false;
      const rollupAdjustments = [];
      const queueUpdates = [];
      for (const [idxKey, dig] of Object.entries(digests)) {
        if (dig.isProvisional !== 1)
          continue;
        const repriced = priceTokenUsage({
          model: dig.model,
          occurredAtMs: dig.occurredMinuteMs,
          catalog: params.priceCatalog,
          usage: {
            inputTokens: dig.inTokens,
            outputTokens: dig.outTokens,
            cacheReadTokens: dig.crTokens,
            cacheWriteTokens: dig.cwTokens,
            thinkingTokens: dig.thinkingTokens,
            thinkingAlreadyInOutput: dig.thinkingTokens === 0
          }
        });
        if (repriced.pricingStatus === "provisional_priced" && repriced.costMicroUsd === dig.costMicroUsd) {
          continue;
        }
        const nextIsProv = repriced.pricingStatus === "provisional_priced" ? 1 : 0;
        const nextHash = await computePayloadHash({
          accountBlindId: dig.accountBlindId,
          bucketId: dig.bucketId,
          weeklyBucketId: dig.weeklyBucketId ?? null,
          model: repriced.normalizedModel,
          in: dig.inTokens,
          out: dig.outTokens,
          cr: dig.crTokens,
          cw: dig.cwTokens,
          th: dig.thinkingTokens,
          cost: repriced.costMicroUsd,
          status: repriced.pricingStatus,
          occurredMinuteMs: dig.occurredMinuteMs,
          windowResetAtMs: dig.windowResetAtMs,
          weeklyWindowResetAtMs: dig.weeklyWindowResetAtMs ?? null
        });
        digests[idxKey] = {
          ...dig,
          hash: nextHash,
          costMicroUsd: repriced.costMicroUsd,
          totalTokens: repriced.totalTokens,
          isProvisional: nextIsProv
        };
        changed = true;
        repricedStepsCount += 1;
        rollupAdjustments.push({
          dCost: repriced.costMicroUsd - dig.costMicroUsd,
          dProv: nextIsProv - dig.isProvisional,
          hourKeyMs: dig.hourKeyMs,
          accountBlindId: dig.accountBlindId,
          bucketId: dig.bucketId,
          model: dig.model
        });
        if (params.familyId && /^[0-9a-f]{64}$/.test(dig.accountBlindId)) {
          const targets = [
            {
              eventId: dig.eventId,
              bucketId: dig.bucketId,
              windowResetAtMs: dig.windowResetAtMs
            }
          ];
          if (dig.weeklyEventId && dig.weeklyBucketId) {
            targets.push({
              eventId: dig.weeklyEventId,
              bucketId: dig.weeklyBucketId,
              windowResetAtMs: dig.weeklyWindowResetAtMs ?? dig.occurredMinuteMs + 7 * 864e5
            });
          }
          for (const tgt of targets) {
            const shouldEncrypt = (params.privacyMode ?? "e2ee_strict") === "e2ee_strict" && Boolean(params.kE2ee);
            const e2eeDetailBlob = shouldEncrypt && params.kE2ee ? await encryptE2eeBlob(params.kE2ee, {
              model: repriced.normalizedModel,
              in: dig.inTokens,
              out: dig.outTokens,
              cr: dig.crTokens,
              cw: dig.cwTokens,
              th: dig.thinkingTokens,
              rootKey: rootSessionKey.slice(0, 16)
            }, {
              familyId: params.familyId,
              recordType: "event_detail",
              accountBlindId: dig.accountBlindId,
              eventId: tgt.eventId,
              occurredMinuteMs: dig.occurredMinuteMs
            }) : null;
            const unsignedCore = {
              eventId: tgt.eventId,
              accountBlindId: dig.accountBlindId,
              bucketId: tgt.bucketId,
              occurredMinuteMs: dig.occurredMinuteMs,
              windowResetAtMs: tgt.windowResetAtMs,
              totalTokens: repriced.totalTokens,
              costMicroUsd: repriced.costMicroUsd,
              pricingStatus: repriced.pricingStatus,
              e2eeDetailBlob
            };
            const payloadHash = await computePayloadHash(unsignedCore);
            const outboundEvent = OutboundUsageEventSchema.parse({
              ...unsignedCore,
              payloadHash
            });
            assertZeroForbiddenOutboundData(outboundEvent, "$.repricedOutboundEvent");
            queueUpdates.push({
              event: outboundEvent,
              payloadJson: JSON.stringify(outboundEvent)
            });
          }
        }
      }
      if (changed) {
        this.db.exec("BEGIN IMMEDIATE");
        try {
          updateCpStmt.run(JSON.stringify(digests), cp.path_hash);
          for (const adj of rollupAdjustments) {
            updateRollupStmt.run(adj.dCost, adj.dProv, adj.hourKeyMs, adj.accountBlindId, rootSessionKey, adj.bucketId, adj.model);
          }
          for (const q of queueUpdates) {
            upsertQueueStmt.run(q.event.eventId, q.event.accountBlindId, q.event.bucketId, q.event.occurredMinuteMs, q.payloadJson, q.event.payloadHash);
            updatedQueueEvents += 1;
          }
          this.db.exec("COMMIT");
        } catch (err) {
          this.db.exec("ROLLBACK");
          throw err;
        }
      }
    }
    return { repricedStepsCount, updatedQueueEvents };
  }
  purgeAccountOutboundQueue(accountBlindId) {
    this.db.prepare("DELETE FROM outbound_events_queue WHERE account_blind_id = ?").run(accountBlindId);
  }
  pruneOldLocalRollups(nowMs = Date.now()) {
    const cutoff = Math.trunc(nowMs - LOCAL_ROLLUP_RETENTION_MS);
    this.db.prepare("DELETE FROM local_hourly_rollups WHERE hour_key_ms < ?").run(cutoff);
  }
  queryLocalTotalSummary(accountBlindId) {
    const row = accountBlindId ? this.db.prepare(`SELECT
               COALESCE(SUM(steps_count), 0) AS stepsCount,
               COALESCE(SUM(total_tokens), 0) AS totalTokens,
               COALESCE(SUM(cost_micro_usd), 0) AS costMicroUsd,
               COALESCE(SUM(input_tokens), 0) AS inputTokens,
               COALESCE(SUM(output_tokens), 0) AS outputTokens,
               COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
               COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
               COALESCE(SUM(thinking_tokens), 0) AS thinkingTokens
             FROM local_hourly_rollups
             WHERE account_blind_id = ?`).get(accountBlindId) : this.db.prepare(`SELECT
               COALESCE(SUM(steps_count), 0) AS stepsCount,
               COALESCE(SUM(total_tokens), 0) AS totalTokens,
               COALESCE(SUM(cost_micro_usd), 0) AS costMicroUsd,
               COALESCE(SUM(input_tokens), 0) AS inputTokens,
               COALESCE(SUM(output_tokens), 0) AS outputTokens,
               COALESCE(SUM(cache_read_tokens), 0) AS cacheReadTokens,
               COALESCE(SUM(cache_write_tokens), 0) AS cacheWriteTokens,
               COALESCE(SUM(thinking_tokens), 0) AS thinkingTokens
             FROM local_hourly_rollups`).get();
    return {
      stepsCount: Number(row.stepsCount ?? 0),
      totalTokens: Number(row.totalTokens ?? 0),
      costMicroUsd: Number(row.costMicroUsd ?? 0),
      inputTokens: Number(row.inputTokens ?? 0),
      outputTokens: Number(row.outputTokens ?? 0),
      cacheReadTokens: Number(row.cacheReadTokens ?? 0),
      cacheWriteTokens: Number(row.cacheWriteTokens ?? 0),
      thinkingTokens: Number(row.thinkingTokens ?? 0)
    };
  }
  querySwarmTreeRollups(limit = 20) {
    const rows = this.db.prepare(`SELECT
           root_session_key AS rootSessionKey,
           SUM(steps_count) AS stepsCount,
           SUM(total_tokens) AS totalTokens,
           SUM(cost_micro_usd) AS costMicroUsd,
           SUM(thinking_tokens) AS thinkingTokens,
           SUM(compaction_tokens) AS compactionTokens
         FROM local_hourly_rollups
         GROUP BY root_session_key
         ORDER BY MAX(hour_key_ms) DESC
         LIMIT ?`).all(limit);
    return rows.map((r) => ({
      rootSessionKey: String(r.rootSessionKey ?? ""),
      stepsCount: Number(r.stepsCount ?? 0),
      totalTokens: Number(r.totalTokens ?? 0),
      costMicroUsd: Number(r.costMicroUsd ?? 0),
      thinkingTokens: Number(r.thinkingTokens ?? 0),
      compactionTokens: Number(r.compactionTokens ?? 0)
    }));
  }
};
async function scanTranscriptIncremental(params) {
  const resolvedPath = path8.resolve(params.transcriptPath);
  if (!fs8.existsSync(resolvedPath)) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: 0,
      inheritedModel: "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: 0,
      activeCacheHitRatio: 1
    };
  }
  const stat = fs8.statSync(resolvedPath);
  const fileLen = stat.size;
  const mtimeMs = Math.trunc(stat.mtimeMs);
  const pHash = canonicalPathHash(resolvedPath);
  const fastCp = params.fastCheckpointIndex?.get(pHash);
  if (fastCp && fastCp.fileLen === fileLen && fastCp.safeNewlineOffset === fileLen && fastCp.mtimeMs === mtimeMs) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: fastCp.safeNewlineOffset,
      inheritedModel: "unknown",
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: 0,
      activeCacheHitRatio: 1
    };
  }
  const existingCp = params.stateDb.db.prepare(`SELECT file_len, mtime_ms, head_sha256, safe_newline_offset, current_inherited_model, step_digests_json, compaction_tokens_recorded
       FROM scanner_checkpoints WHERE path_hash = ?`).get(pHash);
  if (existingCp && existingCp.file_len === fileLen && existingCp.safe_newline_offset === fileLen && existingCp.mtime_ms === mtimeMs) {
    return {
      skippedO1: true,
      fullRescanned: false,
      safeNewlineOffset: existingCp.safe_newline_offset,
      inheritedModel: existingCp.current_inherited_model,
      bypassDroppedSteps: 0,
      upsertedQueueEvents: 0,
      activeContextTokens: 0,
      activeCacheHitRatio: 1
    };
  }
  const sessionId = params.sessionId ?? inferSessionIdFromTranscriptPath(resolvedPath);
  const rootSessionId = params.rootSessionId ?? params.rootByConversationId?.get(sessionId) ?? sessionId;
  const oldStepDigests = existingCp ? JSON.parse(existingCp.step_digests_json) : {};
  const fd = fs8.openSync(resolvedPath, "r");
  let headSha256 = "";
  let fullRescanned = false;
  let readStartOffset = 0;
  let inheritedModel = "unknown";
  let tailBuffer;
  try {
    const headLen = Math.min(HEAD_HASH_BYTES, fileLen);
    const headBuf = Buffer.allocUnsafe(headLen);
    if (headLen > 0) {
      fs8.readSync(fd, headBuf, 0, headLen, 0);
      headSha256 = fastSha256Hex(headBuf);
    }
    const prevSafeOffset = existingCp?.safe_newline_offset ?? 0;
    const prevHeadLen = Math.min(HEAD_HASH_BYTES, prevSafeOffset);
    const sub4kHeadChanged = existingCp !== void 0 && prevSafeOffset > 0 && prevSafeOffset < HEAD_HASH_BYTES && fileLen >= prevSafeOffset && existingCp.head_sha256 !== "" && fastSha256Hex(headBuf.subarray(0, prevSafeOffset)) !== existingCp.head_sha256;
    const truncatedOrRewritten = existingCp !== void 0 && (fileLen < prevSafeOffset || prevHeadLen >= HEAD_HASH_BYTES && headSha256 !== existingCp.head_sha256 || sub4kHeadChanged);
    if (truncatedOrRewritten) {
      fullRescanned = true;
      readStartOffset = 0;
      inheritedModel = "unknown";
    } else if (existingCp) {
      readStartOffset = prevSafeOffset;
      inheritedModel = existingCp.current_inherited_model || "unknown";
    }
    const bytesToRead = Math.max(0, fileLen - readStartOffset);
    tailBuffer = Buffer.allocUnsafe(bytesToRead);
    let totalRead = 0;
    while (totalRead < bytesToRead) {
      const n = fs8.readSync(fd, tailBuffer, totalRead, bytesToRead - totalRead, readStartOffset + totalRead);
      if (n <= 0) {
        break;
      }
      totalRead += n;
    }
    if (totalRead < bytesToRead) {
      tailBuffer = tailBuffer.subarray(0, totalRead);
    }
  } finally {
    fs8.closeSync(fd);
  }
  const parsedStepsInBatch = /* @__PURE__ */ new Map();
  let safeOffsetInBuf = 0;
  let lineStart = 0;
  const nowMs = params.nowMs ?? Date.now();
  for (let i = 0; i < tailBuffer.length; i++) {
    if (tailBuffer[i] !== 10) {
      continue;
    }
    const lineSlice = tailBuffer.subarray(lineStart, i);
    const lineText = lineSlice.toString("utf8").trim();
    lineStart = i + 1;
    if (lineText.length === 0) {
      safeOffsetInBuf = i + 1;
      continue;
    }
    let parsedRow;
    try {
      const val = JSON.parse(lineText);
      if (!val || typeof val !== "object" || Array.isArray(val)) {
        safeOffsetInBuf = i + 1;
        continue;
      }
      parsedRow = val;
    } catch {
      safeOffsetInBuf = i + 1;
      continue;
    }
    safeOffsetInBuf = i + 1;
    const rowType = typeof parsedRow.type === "string" ? parsedRow.type : "";
    if (rowType === "USER_INPUT") {
      const switchedModel = extractModelSelectionFromUserInput(parsedRow);
      if (switchedModel) {
        inheritedModel = switchedModel;
      }
      continue;
    }
    if (rowType === "PLANNER_RESPONSE") {
      if (typeof parsedRow.status === "string" && parsedRow.status.toUpperCase() !== "DONE") {
        continue;
      }
      const rawStepIdx = parsedRow.step_index ?? parsedRow.stepIndex;
      if (typeof rawStepIdx !== "number" || !Number.isInteger(rawStepIdx) || rawStepIdx < 0) {
        continue;
      }
      const usageNode = parsedRow.usage && typeof parsedRow.usage === "object" ? parsedRow.usage : null;
      const inputTokens = toNonNegInt(parsedRow.input_tokens ?? parsedRow.inputTokens ?? usageNode?.input_tokens ?? usageNode?.inputTokens);
      const outputTokens = toNonNegInt(parsedRow.output_tokens ?? parsedRow.outputTokens ?? usageNode?.output_tokens ?? usageNode?.outputTokens);
      const cacheReadTokens = toNonNegInt(parsedRow.cache_read_tokens ?? parsedRow.cacheReadTokens ?? usageNode?.cache_read_tokens ?? usageNode?.cacheReadTokens);
      const cacheWriteTokens = toNonNegInt(parsedRow.cache_write_tokens ?? parsedRow.cacheWriteTokens ?? usageNode?.cache_write_tokens ?? usageNode?.cacheWriteTokens);
      const explicitModel = typeof parsedRow.model === "string" && parsedRow.model.trim().length > 0 && parsedRow.model.trim().toLowerCase() !== "auto" && parsedRow.model.trim().toLowerCase() !== "unknown" ? parsedRow.model.trim() : null;
      const createdAtMs = parseTimestampMs(parsedRow.created_at ?? parsedRow.createdAt ?? parsedRow.timestamp, mtimeMs || nowMs);
      parsedStepsInBatch.set(rawStepIdx, {
        stepIndex: rawStepIdx,
        explicitModel,
        inheritedModelAtStep: inheritedModel,
        createdAtMs,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheWriteTokens
      });
    }
  }
  const newSafeNewlineOffset = readStartOffset + safeOffsetInBuf;
  let checkpointHeadSha256 = headSha256;
  if (newSafeNewlineOffset < HEAD_HASH_BYTES) {
    const fdHead = fs8.openSync(resolvedPath, "r");
    try {
      const hLen = Math.min(HEAD_HASH_BYTES, newSafeNewlineOffset);
      const hBuf = Buffer.allocUnsafe(hLen);
      if (hLen > 0) {
        fs8.readSync(fdHead, hBuf, 0, hLen, 0);
        checkpointHeadSha256 = fastSha256Hex(hBuf);
      } else {
        checkpointHeadSha256 = "";
      }
    } finally {
      fs8.closeSync(fdHead);
    }
  }
  const sqliteCal = (parsedStepsInBatch.size > 0 || fullRescanned) && params.sessionSqliteDbPath ? calibrateSessionFromSqlite(params.sessionSqliteDbPath, params.sqliteBatchBudget) : null;
  const rootSessionKey = await computePseudonymousSessionKey(params.devicePseudonymKey, rootSessionId);
  const nextStepDigests = fullRescanned ? {} : { ...oldStepDigests };
  let bypassDroppedSteps = 0;
  let upsertedQueueEvents = 0;
  let activeContextTokens = 0;
  let activeCacheHitRatio = 1;
  const pendingQueueUpserts = [];
  const rollupDeltas = [];
  const deletedQueueEventIds = [];
  const checkSyncedStmt = params.stateDb.db.prepare("SELECT synced_hash FROM outbound_events_queue WHERE event_id = ?");
  if (fullRescanned) {
    for (const [oldIdxStr, oldDig] of Object.entries(oldStepDigests)) {
      const oldIdx = Number(oldIdxStr);
      if (!parsedStepsInBatch.has(oldIdx)) {
        rollupDeltas.push({
          hourKeyMs: oldDig.hourKeyMs,
          accountBlindId: oldDig.accountBlindId,
          rootSessionKey,
          bucketId: oldDig.bucketId,
          modelNormalized: oldDig.model,
          dSteps: -1,
          dIn: -oldDig.inTokens,
          dOut: -oldDig.outTokens,
          dCr: -oldDig.crTokens,
          dCw: -oldDig.cwTokens,
          dThinking: -oldDig.thinkingTokens,
          dCompaction: 0,
          dTotal: -oldDig.totalTokens,
          dCost: -oldDig.costMicroUsd,
          dProv: -oldDig.isProvisional
        });
        const oldTargets = [
          {
            eventId: oldDig.eventId,
            bucketId: oldDig.bucketId,
            windowResetAtMs: oldDig.windowResetAtMs
          }
        ];
        if (oldDig.weeklyEventId && oldDig.weeklyBucketId) {
          oldTargets.push({
            eventId: oldDig.weeklyEventId,
            bucketId: oldDig.weeklyBucketId,
            windowResetAtMs: oldDig.weeklyWindowResetAtMs ?? oldDig.occurredMinuteMs + 7 * 864e5
          });
        }
        for (const oldTgt of oldTargets) {
          const existingQ = checkSyncedStmt.get(oldTgt.eventId);
          if (existingQ?.synced_hash && params.familyId && /^[0-9a-f]{64}$/.test(oldDig.accountBlindId)) {
            const zeroCore = {
              eventId: oldTgt.eventId,
              accountBlindId: oldDig.accountBlindId,
              bucketId: oldTgt.bucketId,
              occurredMinuteMs: oldDig.occurredMinuteMs,
              windowResetAtMs: oldTgt.windowResetAtMs,
              totalTokens: 0,
              costMicroUsd: 0,
              pricingStatus: "priced",
              e2eeDetailBlob: null
            };
            const zeroHash = await computePayloadHash(zeroCore);
            const zeroEvent = OutboundUsageEventSchema.parse({
              ...zeroCore,
              payloadHash: zeroHash
            });
            assertZeroForbiddenOutboundData(zeroEvent, "$.zeroRevisionEvent");
            pendingQueueUpserts.push({
              event: zeroEvent,
              payloadJson: JSON.stringify(zeroEvent)
            });
          } else {
            deletedQueueEventIds.push(oldTgt.eventId);
          }
        }
      }
    }
  }
  const prevCompactionRecorded = Number(existingCp?.compaction_tokens_recorded ?? 0);
  const currCompactionTotal = sqliteCal?.compactionTokensTotal ?? prevCompactionRecorded;
  let remainingCompactionDelta = Math.max(0, currCompactionTotal - prevCompactionRecorded);
  for (const [stepIdx, step] of parsedStepsInBatch.entries()) {
    const promptWindow = step.inputTokens + step.cacheReadTokens;
    if (promptWindow > 0) {
      activeContextTokens = promptWindow;
      activeCacheHitRatio = step.cacheReadTokens / promptWindow;
    }
    const resolvedAccount = params.stateDb.resolveAccountAtTimestamp(step.createdAtMs, params.fallbackAccountOrBypass);
    if (resolvedAccount === "local_bypass") {
      bypassDroppedSteps++;
      continue;
    }
    const oldDig = oldStepDigests[String(stepIdx)];
    const tierBModel = sqliteCal?.stepModels.get(stepIdx) ?? null;
    const rawResolvedModel = step.explicitModel ?? (step.inheritedModelAtStep !== "unknown" ? step.inheritedModelAtStep : null) ?? tierBModel ?? (oldDig && oldDig.model !== "unknown" ? oldDig.model : null) ?? "unknown";
    const rawThinking = sqliteCal?.stepThinkingTokens.get(stepIdx) ?? 0;
    const thinkingAlreadyInOutput = sqliteCal?.stepThinkingAlreadyInOutput.get(stepIdx) ?? rawThinking === 0;
    const standaloneThinking = thinkingAlreadyInOutput ? 0 : rawThinking;
    const priced = priceTokenUsage({
      model: rawResolvedModel,
      occurredAtMs: step.createdAtMs,
      catalog: params.priceCatalog,
      usage: {
        inputTokens: step.inputTokens,
        outputTokens: step.outputTokens,
        cacheReadTokens: step.cacheReadTokens,
        cacheWriteTokens: step.cacheWriteTokens,
        thinkingTokens: standaloneThinking,
        thinkingAlreadyInOutput: standaloneThinking === 0
      }
    });
    const bucketId = priced.defaultFiveHourBucketId;
    const weeklyCandidateId = priced.defaultWeeklyBucketId;
    const shouldEmitWeekly = Boolean(params.emitWeeklyBucket) || Boolean(params.windowResetByBucketId?.has(weeklyCandidateId)) || Boolean(params.activeBucketIds?.has(weeklyCandidateId));
    const weeklyBucketId = shouldEmitWeekly ? weeklyCandidateId : null;
    const occurredMinuteMs = Math.floor(step.createdAtMs / 6e4) * 6e4;
    const hourKeyMs = Math.floor(step.createdAtMs / 36e5) * 36e5;
    const windowResetAtMs = params.windowResetByBucketId?.get(bucketId) ?? occurredMinuteMs + 5 * 36e5;
    const weeklyWindowResetAtMs = weeklyBucketId ? params.windowResetByBucketId?.get(weeklyBucketId) ?? occurredMinuteMs + 7 * 864e5 : null;
    const eventId = await computeIdempotentEventId(params.devicePseudonymKey, sessionId, stepIdx);
    const weeklyEventId = weeklyBucketId ? await computeIdempotentEventId(params.devicePseudonymKey, `${sessionId}#bucket:${weeklyBucketId}`, stepIdx) : null;
    const stepHash = await computePayloadHash({
      accountBlindId: resolvedAccount,
      bucketId,
      weeklyBucketId,
      model: priced.normalizedModel,
      in: step.inputTokens,
      out: step.outputTokens,
      cr: step.cacheReadTokens,
      cw: step.cacheWriteTokens,
      th: standaloneThinking,
      cost: priced.costMicroUsd,
      status: priced.pricingStatus,
      occurredMinuteMs,
      windowResetAtMs,
      weeklyWindowResetAtMs
    });
    const newDig = {
      hash: stepHash,
      model: priced.normalizedModel,
      bucketId,
      weeklyBucketId,
      accountBlindId: resolvedAccount,
      inTokens: step.inputTokens,
      outTokens: step.outputTokens,
      crTokens: step.cacheReadTokens,
      cwTokens: step.cacheWriteTokens,
      thinkingTokens: standaloneThinking,
      totalTokens: priced.totalTokens,
      costMicroUsd: priced.costMicroUsd,
      isProvisional: priced.pricingStatus === "provisional_priced" ? 1 : 0,
      occurredMinuteMs,
      hourKeyMs,
      windowResetAtMs,
      weeklyWindowResetAtMs,
      eventId,
      weeklyEventId
    };
    nextStepDigests[String(stepIdx)] = newDig;
    const compactionCredit = remainingCompactionDelta;
    remainingCompactionDelta = 0;
    if (oldDig && oldDig.hash === newDig.hash) {
      if (compactionCredit > 0) {
        rollupDeltas.push({
          hourKeyMs: newDig.hourKeyMs,
          accountBlindId: newDig.accountBlindId,
          rootSessionKey,
          bucketId: newDig.bucketId,
          modelNormalized: newDig.model,
          dSteps: 0,
          dIn: 0,
          dOut: 0,
          dCr: 0,
          dCw: 0,
          dThinking: 0,
          dCompaction: compactionCredit,
          dTotal: 0,
          dCost: 0,
          dProv: 0
        });
      }
      continue;
    }
    if (oldDig) {
      rollupDeltas.push({
        hourKeyMs: oldDig.hourKeyMs,
        accountBlindId: oldDig.accountBlindId,
        rootSessionKey,
        bucketId: oldDig.bucketId,
        modelNormalized: oldDig.model,
        dSteps: -1,
        dIn: -oldDig.inTokens,
        dOut: -oldDig.outTokens,
        dCr: -oldDig.crTokens,
        dCw: -oldDig.cwTokens,
        dThinking: -oldDig.thinkingTokens,
        dCompaction: 0,
        dTotal: -oldDig.totalTokens,
        dCost: -oldDig.costMicroUsd,
        dProv: -oldDig.isProvisional
      });
    }
    rollupDeltas.push({
      hourKeyMs: newDig.hourKeyMs,
      accountBlindId: newDig.accountBlindId,
      rootSessionKey,
      bucketId: newDig.bucketId,
      modelNormalized: newDig.model,
      dSteps: 1,
      dIn: newDig.inTokens,
      dOut: newDig.outTokens,
      dCr: newDig.crTokens,
      dCw: newDig.cwTokens,
      dThinking: newDig.thinkingTokens,
      dCompaction: compactionCredit,
      dTotal: newDig.totalTokens,
      dCost: newDig.costMicroUsd,
      dProv: newDig.isProvisional
    });
    if (params.familyId && /^[0-9a-f]{64}$/.test(resolvedAccount)) {
      const emitTargets = [
        {
          eventId,
          bucketId,
          windowResetAtMs
        }
      ];
      if (weeklyBucketId && weeklyEventId && weeklyWindowResetAtMs !== null) {
        emitTargets.push({
          eventId: weeklyEventId,
          bucketId: weeklyBucketId,
          windowResetAtMs: weeklyWindowResetAtMs
        });
      }
      for (const tgt of emitTargets) {
        const shouldEncrypt = (params.privacyMode ?? "e2ee_strict") === "e2ee_strict" && Boolean(params.kE2ee);
        const e2eeDetailBlob = shouldEncrypt && params.kE2ee ? await encryptE2eeBlob(params.kE2ee, {
          model: priced.normalizedModel,
          in: step.inputTokens,
          out: step.outputTokens,
          cr: step.cacheReadTokens,
          cw: step.cacheWriteTokens,
          th: standaloneThinking,
          rootKey: rootSessionKey.slice(0, 16)
        }, {
          familyId: params.familyId,
          recordType: "event_detail",
          accountBlindId: resolvedAccount,
          eventId: tgt.eventId,
          occurredMinuteMs
        }) : null;
        const unsignedCore = {
          eventId: tgt.eventId,
          accountBlindId: resolvedAccount,
          bucketId: tgt.bucketId,
          occurredMinuteMs,
          windowResetAtMs: tgt.windowResetAtMs,
          totalTokens: priced.totalTokens,
          costMicroUsd: priced.costMicroUsd,
          pricingStatus: priced.pricingStatus,
          e2eeDetailBlob
        };
        const payloadHash = await computePayloadHash(unsignedCore);
        const outboundEvent = OutboundUsageEventSchema.parse({
          ...unsignedCore,
          payloadHash
        });
        assertZeroForbiddenOutboundData(outboundEvent, "$.queuedOutboundEvent");
        pendingQueueUpserts.push({
          event: outboundEvent,
          payloadJson: JSON.stringify(outboundEvent)
        });
      }
    }
  }
  if (remainingCompactionDelta > 0) {
    const anyDig = Object.values(nextStepDigests)[0];
    if (anyDig && anyDig.accountBlindId !== "local_bypass") {
      rollupDeltas.push({
        hourKeyMs: anyDig.hourKeyMs,
        accountBlindId: anyDig.accountBlindId,
        rootSessionKey,
        bucketId: anyDig.bucketId,
        modelNormalized: anyDig.model,
        dSteps: 0,
        dIn: 0,
        dOut: 0,
        dCr: 0,
        dCw: 0,
        dThinking: 0,
        dCompaction: remainingCompactionDelta,
        dTotal: 0,
        dCost: 0,
        dProv: 0
      });
    }
  }
  const upsertCpStmt = params.stateDb.db.prepare(`
    INSERT INTO scanner_checkpoints (
      path_hash, transcript_path, session_id, root_session_id,
      file_len, mtime_ms, head_sha256, safe_newline_offset,
      current_inherited_model, step_digests_json, compaction_tokens_recorded
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(path_hash) DO UPDATE SET
      transcript_path = excluded.transcript_path,
      session_id = excluded.session_id,
      root_session_id = excluded.root_session_id,
      file_len = excluded.file_len,
      mtime_ms = excluded.mtime_ms,
      head_sha256 = excluded.head_sha256,
      safe_newline_offset = excluded.safe_newline_offset,
      current_inherited_model = excluded.current_inherited_model,
      step_digests_json = excluded.step_digests_json,
      compaction_tokens_recorded = excluded.compaction_tokens_recorded
  `);
  const upsertRollupStmt = params.stateDb.db.prepare(`
    INSERT INTO local_hourly_rollups (
      hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized,
      steps_count, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
      thinking_tokens, compaction_tokens, total_tokens, cost_micro_usd, provisional_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(hour_key_ms, account_blind_id, root_session_key, bucket_id, model_normalized) DO UPDATE SET
      steps_count = MAX(0, local_hourly_rollups.steps_count + excluded.steps_count),
      input_tokens = MAX(0, local_hourly_rollups.input_tokens + excluded.input_tokens),
      output_tokens = MAX(0, local_hourly_rollups.output_tokens + excluded.output_tokens),
      cache_read_tokens = MAX(0, local_hourly_rollups.cache_read_tokens + excluded.cache_read_tokens),
      cache_write_tokens = MAX(0, local_hourly_rollups.cache_write_tokens + excluded.cache_write_tokens),
      thinking_tokens = MAX(0, local_hourly_rollups.thinking_tokens + excluded.thinking_tokens),
      compaction_tokens = MAX(0, local_hourly_rollups.compaction_tokens + excluded.compaction_tokens),
      total_tokens = MAX(0, local_hourly_rollups.total_tokens + excluded.total_tokens),
      cost_micro_usd = MAX(0, local_hourly_rollups.cost_micro_usd + excluded.cost_micro_usd),
      provisional_count = MAX(0, local_hourly_rollups.provisional_count + excluded.provisional_count)
  `);
  const upsertQueueStmt = params.stateDb.db.prepare(`
    INSERT INTO outbound_events_queue (
      event_id, account_blind_id, bucket_id, occurred_minute_ms,
      payload_json, payload_hash, synced_hash, retry_count, next_retry_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, 0, 0)
    ON CONFLICT(event_id) DO UPDATE SET
      account_blind_id = excluded.account_blind_id,
      bucket_id = excluded.bucket_id,
      occurred_minute_ms = excluded.occurred_minute_ms,
      payload_json = excluded.payload_json,
      payload_hash = excluded.payload_hash,
      retry_count = CASE
        WHEN outbound_events_queue.payload_hash != excluded.payload_hash THEN 0
        ELSE outbound_events_queue.retry_count
      END,
      next_retry_at_ms = CASE
        WHEN outbound_events_queue.payload_hash != excluded.payload_hash THEN 0
        ELSE outbound_events_queue.next_retry_at_ms
      END
  `);
  const deleteQueueStmt = params.stateDb.db.prepare("DELETE FROM outbound_events_queue WHERE event_id = ? AND synced_hash IS NULL");
  params.stateDb.db.exec("BEGIN IMMEDIATE");
  try {
    upsertCpStmt.run(pHash, resolvedPath, sessionId, rootSessionId, fileLen, mtimeMs, checkpointHeadSha256, newSafeNewlineOffset, inheritedModel, JSON.stringify(nextStepDigests), Math.max(prevCompactionRecorded, currCompactionTotal));
    for (const d of rollupDeltas) {
      upsertRollupStmt.run(d.hourKeyMs, d.accountBlindId, d.rootSessionKey, d.bucketId, d.modelNormalized, d.dSteps, d.dIn, d.dOut, d.dCr, d.dCw, d.dThinking, d.dCompaction, d.dTotal, d.dCost, d.dProv);
    }
    for (const delId of deletedQueueEventIds) {
      deleteQueueStmt.run(delId);
    }
    for (const q of pendingQueueUpserts) {
      upsertQueueStmt.run(q.event.eventId, q.event.accountBlindId, q.event.bucketId, q.event.occurredMinuteMs, q.payloadJson, q.event.payloadHash);
      upsertedQueueEvents++;
    }
    params.stateDb.db.exec("COMMIT");
  } catch (err) {
    params.stateDb.db.exec("ROLLBACK");
    throw err;
  }
  return {
    skippedO1: false,
    fullRescanned,
    safeNewlineOffset: newSafeNewlineOffset,
    inheritedModel,
    bypassDroppedSteps,
    upsertedQueueEvents,
    activeContextTokens,
    activeCacheHitRatio
  };
}
async function scanBrainDirectoryIncremental(params) {
  const fastCheckpointIndex = params.stateDb.preloadCheckpointFastIndex();
  const sqliteBatchBudget = { bytesCopiedSoFar: 0 };
  const seenSessions = /* @__PURE__ */ new Set();
  let totalSessionsChecked = 0;
  let skippedO1Count = 0;
  let scannedCount = 0;
  let upsertedQueueEvents = 0;
  let bypassDroppedSteps = 0;
  let latestContextTokens = 0;
  let latestCacheHitRatio = 1;
  for (const brainDir of params.brainRootDirs) {
    if (!fs8.existsSync(brainDir)) {
      continue;
    }
    let dirEntries;
    try {
      dirEntries = fs8.readdirSync(brainDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ent of dirEntries) {
      if (!ent.isDirectory() || ent.isSymbolicLink()) {
        continue;
      }
      const sessionId = ent.name;
      if (seenSessions.has(sessionId)) {
        continue;
      }
      const logsDir = path8.join(brainDir, sessionId, ".system_generated", "logs");
      const fullJsonl = path8.join(logsDir, "transcript_full.jsonl");
      const compactJsonl = path8.join(logsDir, "transcript.jsonl");
      const transcriptPath = fs8.existsSync(fullJsonl) ? fullJsonl : fs8.existsSync(compactJsonl) ? compactJsonl : null;
      if (!transcriptPath) {
        continue;
      }
      seenSessions.add(sessionId);
      totalSessionsChecked++;
      const sessionSqliteDbPath = params.conversationsDbDir ? path8.join(params.conversationsDbDir, `${sessionId}.db`) : null;
      const res = await scanTranscriptIncremental({
        stateDb: params.stateDb,
        transcriptPath,
        sessionId,
        rootByConversationId: params.rootByConversationId,
        sessionSqliteDbPath,
        sqliteBatchBudget,
        fallbackAccountOrBypass: params.fallbackAccountOrBypass,
        familyId: params.familyId,
        privacyMode: params.privacyMode,
        devicePseudonymKey: params.devicePseudonymKey,
        kE2ee: params.kE2ee,
        windowResetByBucketId: params.windowResetByBucketId,
        activeBucketIds: params.activeBucketIds,
        emitWeeklyBucket: params.emitWeeklyBucket,
        priceCatalog: params.priceCatalog,
        fastCheckpointIndex,
        nowMs: params.nowMs
      });
      if (res.skippedO1) {
        skippedO1Count++;
      } else {
        scannedCount++;
        upsertedQueueEvents += res.upsertedQueueEvents;
        bypassDroppedSteps += res.bypassDroppedSteps;
        if (res.activeContextTokens > 0) {
          latestContextTokens = res.activeContextTokens;
          latestCacheHitRatio = res.activeCacheHitRatio;
        }
      }
    }
  }
  return {
    totalSessionsChecked,
    skippedO1Count,
    scannedCount,
    upsertedQueueEvents,
    bypassDroppedSteps,
    latestContextTokens,
    latestCacheHitRatio
  };
}

// ../core/dist/account-guard.js
import { spawnSync as spawnSync2 } from "node:child_process";
import fs9 from "node:fs";
import path9 from "node:path";
async function checkWindowsAccountSwitchSafety(params) {
  const nowMs = params?.nowMs ?? Date.now();
  const isEn = params?.locale === "en";
  const targetMode = params?.targetMode ?? "family";
  const storageUnverified = Boolean(params?.storageUnverified);
  const activity = await inspectActiveConversationsAndSwarmTree({
    conn: params?.conn,
    lsOptions: params?.lsOptions
  });
  const activeTop = activity.activeTopConversationIds.length;
  const activeChildren = activity.activeChildConversationIds.length;
  const activeLocks = activity.activePresenceLockFiles.length;
  const activeHeavyPeers = (params?.peerActiveLeases ?? []).filter((l) => l.expiresAtMs > nowMs && !l.isOwnOtherDevice && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal")).length;
  const blockers = [];
  if (activeTop > 0) {
    blockers.push(isEn ? `${activeTop} top-level conversation(s) are still running locally (RUN_STATE_RUNNING). Wait for active replies to finish before switching accounts.` : `\u672C\u673A\u4ECD\u6709 ${activeTop} \u4E2A\u4E3B\u5BF9\u8BDD\u5904\u4E8E\u8FD0\u884C\u6001 (RUN_STATE_RUNNING)\uFF0C\u8BF7\u7B49\u5F85\u5F53\u524D\u56DE\u590D\u6536\u5C3E\u540E\u518D\u5207\u53F7\u3002`);
  }
  if (activeChildren > 0) {
    blockers.push(isEn ? `${activeChildren} subagent / Swarm worker(s) are still running in the background. Switching now would interrupt tasks and risk credential collision.` : `\u672C\u673A\u4ECD\u6709 ${activeChildren} \u4E2A\u5B50\u4EE3\u7406 / Swarm Worker \u6B63\u5728\u540E\u53F0\u6267\u884C\uFF0C\u5F3A\u884C\u5207\u53F7\u4F1A\u5BFC\u81F4\u4EFB\u52A1\u4E2D\u65AD\u4E0E\u51ED\u636E\u4E32\u53F7\u3002`);
  }
  if (activeLocks > 0) {
    blockers.push(isEn ? `Detected ${activeLocks} active session presence lock(s) (presence/*.lock). Finish active tasks before switching.` : `\u68C0\u6D4B\u5230 ${activeLocks} \u4E2A\u6D3B\u8DC3\u4F1A\u8BDD\u5360\u7528\u9501 (presence/*.lock)\uFF0C\u8BF7\u5148\u7ED3\u675F\u6D3B\u8DC3\u4EFB\u52A1\u3002`);
  }
  if (targetMode === "family" && activeHeavyPeers > 0) {
    blockers.push(isEn ? `${activeHeavyPeers} peer heavy-workload lease(s) (/swarm or /goal) are active in the shared family pool. Switching into the shared family account now risks HTTP 429 contention (or queue in Slot Queue first).` : `\u5BB6\u5EAD\u5171\u4EAB\u6C60\u5F53\u524D\u6709 ${activeHeavyPeers} \u4E2A\u4ED6\u4EBA\u9AD8\u8D1F\u8F7D\u4EFB\u52A1\u79DF\u7EA6 (/swarm \u6216 /goal) \u6B63\u5728\u8FD0\u884C\uFF0C\u6B64\u65F6\u5207\u5165\u5BB6\u5EAD\u5171\u4EAB\u53F7\u6613\u5F15\u53D1 429 \u649E\u8F66\uFF08\u5EFA\u8BAE\u5148\u5728\u300C\u6392\u9EA6\u961F\u5217\u300D\u9884\u7EA6\u6216\u7A0D\u5019\uFF09\u3002`);
  }
  if (!activity.lsReachable) {
    blockers.push(isEn ? "Local Antigravity Language Server is offline or unreachable; active conversation state is unverified (status: unknown)." : "\u672C\u673A Antigravity Language Server \u5F53\u524D\u79BB\u7EBF\u6216\u4E0D\u53EF\u8FBE\uFF0C\u65E0\u6CD5\u5B9E\u65F6\u6838\u9A8C\u6D3B\u8DC3\u5BF9\u8BDD\u72B6\u6001\uFF08\u72B6\u6001\uFF1A\u672A\u77E5\uFF09\u3002");
  }
  const localIdle = activeTop === 0 && activeChildren === 0 && activeLocks === 0;
  const peerBlocked = targetMode === "family" && activeHeavyPeers > 0;
  const status = !localIdle || peerBlocked ? "blocked" : !activity.lsReachable ? "unknown" : "safe";
  const safeToSwitch = status === "safe";
  const tier1Ready = localIdle && !peerBlocked && activity.lsReachable;
  const recommendedTier = params?.needConcurrentDualOpen ? 2 : 1;
  const steps = params?.needConcurrentDualOpen ? isEn ? [
    "[Tier 2 Concurrent Dual-Account Guide] On Windows, the primary OAuth token is stored in OS-user-scoped Win32 Credential Manager under fixed key gemini:antigravity. Never dual-open different accounts under the same Windows user via --user-data-dir alone!",
    "Option A: Create a separate local Windows OS user account (using Windows Fast User Switching) for 100% kernel and Credential Manager isolation.",
    "Option B: Sign in and run agy CLI inside a separate WSL2 Linux distribution for your personal account without affecting the Windows desktop family account."
  ] : [
    "\u3010Tier 2 \u771F\u5E76\u53D1\u53CC\u5F00\u6307\u5F15\u3011Windows \u4E0B\u4E3B\u8D26\u53F7\u51ED\u636E\u4F4D\u4E8E\u5F53\u524D\u7CFB\u7EDF\u7528\u6237\u5168\u5C40 Win32 CredMan \u56FA\u5B9A\u952E gemini:antigravity\uFF0C\u5207\u52FF\u5728\u540C\u4E00 Windows \u7528\u6237\u4E0B\u7528 --user-data-dir \u53CC\u5F00\u4E0D\u540C\u8D26\u53F7\uFF01",
    "\u65B9\u6848 A\uFF1A\u521B\u5EFA\u72EC\u7ACB\u7684 Windows \u672C\u5730\u7CFB\u7EDF\u8D26\u6237\uFF08\u4F7F\u7528 Windows \u5FEB\u901F\u7528\u6237\u5207\u6362\uFF09\uFF0C\u5B9E\u73B0\u5185\u6838\u4E0E\u51ED\u636E\u7BA1\u7406\u5668 100% \u7269\u7406\u9694\u79BB\u3002",
    "\u65B9\u6848 B\uFF1A\u5728\u72EC\u7ACB WSL2 Linux \u53D1\u884C\u7248\u5185\u767B\u5F55\u5E76\u8FD0\u884C agy CLI \u627F\u8F7D\u4E2A\u4EBA\u53F7\u4EFB\u52A1\uFF0C\u4E0E Windows \u684C\u9762\u5BB6\u5EAD\u53F7\u4E92\u4E0D\u5E72\u6270\u3002"
  ] : status === "safe" || status === "unknown" ? isEn ? [
    status === "safe" ? "1. Preflight passed (top-level conversations, Swarm workers, presence locks, and peer heavy leases are clear)." : "1. Preflight passed locally, but Language Server is offline (status: unknown \u2014 visually confirm all IDE windows are idle before signing out).",
    '2. Click official "Sign Out" in Antigravity top-right Account Settings.',
    "3. Complete official Google OAuth sign-in for the target account in your system browser.",
    "4. If you sign into a personal non-family account, the plugin immediately disconnects from the family cloud hub (0 network telemetry) and enters silent Personal Bypass mode."
  ] : [
    status === "safe" ? "1. \u9884\u68C0\u5DF2\u901A\u8FC7\uFF08\u672C\u673A\u4E3B\u5BF9\u8BDD\u3001Swarm \u5B50\u4EE3\u7406\u3001\u6587\u4EF6\u9501\u4E0E\u540C\u4F34\u91CD\u578B\u79DF\u7EA6\u5168\u90E8\u7A7A\u95F2\uFF09\u3002" : "1. \u672C\u5730\u6587\u4EF6\u9501\u9884\u68C0\u5DF2\u901A\u8FC7\uFF0C\u4F46 Language Server \u79BB\u7EBF\uFF08\u72B6\u6001\u672A\u77E5\u2014\u2014\u8BF7\u5728\u767B\u51FA\u524D\u4EBA\u5DE5\u786E\u8BA4\u6240\u6709 IDE \u7A97\u53E3\u5747\u5DF2\u505C\u673A\uFF09\u3002",
    "2. \u5728 Antigravity \u53F3\u4E0A\u89D2\u8D26\u6237\u8BBE\u7F6E\u4E2D\u70B9\u51FB\u539F\u751F\u300CSign Out\uFF08\u9000\u51FA\u767B\u5F55\uFF09\u300D\u3002",
    "3. \u901A\u8FC7\u81EA\u52A8\u5F39\u51FA\u7684\u7CFB\u7EDF\u9ED8\u8BA4\u6D4F\u89C8\u5668\u5B8C\u6210\u76EE\u6807 Google \u8D26\u53F7\u5B98\u65B9 OAuth \u767B\u5F55\u3002",
    "4. \u82E5\u5207\u6362\u81F3\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF0C\u63D2\u4EF6\u68C0\u6D4B\u5230\u65B0\u8EAB\u4EFD\u540E\u5C06 0 \u79D2\u7269\u7406\u65AD\u5F00\u5BB6\u5EAD\u4E91\u8FDE\u63A5\u5E76\u8FDB\u5165\u65E0\u9650\u5236\u76F4\u901A\u6A21\u5F0F\uFF08Bypass\uFF09\u3002"
  ] : isEn ? [
    "Resolve the active local conversations, Swarm workers, or peer heavy-workload lease blockers listed above, re-run preflight until green, and then perform official Sign-Out / Sign-In."
  ] : [
    "\u8BF7\u5148\u7B49\u5F85\u4E0A\u65B9\u5217\u51FA\u7684\u672C\u673A\u5BF9\u8BDD\u3001Swarm \u5B50\u4EE3\u7406\u6216\u540C\u4F34\u91CD\u578B\u79DF\u7EA6\u6536\u5C3E\uFF0C\u91CD\u65B0\u8FD0\u884C\u9884\u68C0\u5168\u7EFF\u540E\u518D\u6267\u884C\u539F\u751F\u767B\u51FA/\u91CD\u767B\u3002"
  ];
  return {
    status,
    safeToSwitch,
    tier1Ready,
    lsReachable: activity.lsReachable,
    storageUnverified,
    targetMode,
    activeLocalConversations: activeTop,
    activeChildConversations: activeChildren,
    activePresenceLocks: activeLocks,
    peerActiveLeases: activeHeavyPeers,
    blockers,
    recommendedTier,
    steps
  };
}

// ../core/dist/account-profiles.js
import { createHash as createHash2 } from "node:crypto";
import fs10 from "node:fs";
var MAX_LOCAL_ACCOUNT_PROFILES = 16;
var MAX_LOCAL_ACCOUNT_ALIAS_LENGTH = 32;
var MAX_PROFILE_STORE_BYTES = 256 * 1024;
var PPM_FULL = 1e6;
function createEmptyStore() {
  return {
    version: 1,
    activeProfileKey: null,
    updatedAtMs: 0,
    profiles: []
  };
}
function clampPpm(value) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(PPM_FULL, Math.round(value)));
}
function normalizeEpochMs(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.round(value);
}
function normalizeResetAtMs(value) {
  if (value === null || value === void 0) {
    return null;
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return Math.round(value);
}
function normalizeSlotWindow(rawWindow, bucketId) {
  const w = typeof rawWindow === "string" ? rawWindow.trim().toLowerCase() : "";
  if (w === "5h" || w === "5hr" || w === "5-hour") {
    return "5h";
  }
  if (w === "weekly" || w === "7d" || w === "week") {
    return "weekly";
  }
  if (w === "other") {
    return "other";
  }
  if (bucketId.includes("5h")) {
    return "5h";
  }
  if (bucketId.includes("weekly") || bucketId.includes("7d")) {
    return "weekly";
  }
  return "other";
}
function sanitizeAlias(rawAlias) {
  return rawAlias.trim().slice(0, MAX_LOCAL_ACCOUNT_ALIAS_LENGTH);
}
function sanitizeQuotaSlots(rawBuckets) {
  if (!Array.isArray(rawBuckets)) {
    return [];
  }
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of rawBuckets) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const slot = item;
    const rawId = typeof slot.bucketId === "string" ? slot.bucketId.trim().toLowerCase() : "";
    if (rawId.length < 2 || seen.has(rawId) || isFlowBucket(rawId)) {
      continue;
    }
    if (typeof slot.remainingPpm !== "number" || !Number.isFinite(slot.remainingPpm)) {
      continue;
    }
    seen.add(rawId);
    out.push({
      bucketId: rawId.slice(0, 48),
      window: normalizeSlotWindow(slot.window, rawId),
      remainingPpm: clampPpm(slot.remainingPpm),
      resetAtMs: normalizeResetAtMs(slot.resetAtMs)
    });
  }
  return out;
}
function sanitizeStoredProfile(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw;
  const email = typeof obj.email === "string" ? obj.email.trim().toLowerCase() : "";
  if (!email || !email.includes("@")) {
    return null;
  }
  const profileKey = deriveLocalProfileKey(email);
  const fallbackName = email.split("@")[0] || email;
  const displayName = typeof obj.displayName === "string" && obj.displayName.trim().length > 0 ? obj.displayName.trim().slice(0, 64) : fallbackName.slice(0, 64);
  const planTier = typeof obj.planTier === "string" ? obj.planTier.trim().slice(0, 64) : "";
  const alias = typeof obj.alias === "string" ? sanitizeAlias(obj.alias) : "";
  const mode = typeof obj.mode === "string" && obj.mode.trim().length > 0 ? obj.mode.trim().slice(0, 32) : "local_only";
  return {
    profileKey,
    displayName,
    email,
    planTier,
    alias,
    isFamilyAccount: Boolean(obj.isFamilyAccount),
    mode,
    needsRelogin: Boolean(obj.needsRelogin),
    syncedAtMs: normalizeEpochMs(obj.syncedAtMs),
    buckets: sanitizeQuotaSlots(obj.buckets)
  };
}
function writeStoreAtomic(filePath, store) {
  atomicWriteFileSync(filePath, JSON.stringify(store, null, 2));
}
function deriveLocalProfileKey(email) {
  return createHash2("sha256").update(email.trim().toLowerCase(), "utf8").digest("hex").slice(0, 16);
}
function readLocalAccountProfiles(filePath) {
  if (!fs10.existsSync(filePath)) {
    return createEmptyStore();
  }
  try {
    const stat = fs10.statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_PROFILE_STORE_BYTES) {
      return createEmptyStore();
    }
    const parsed = JSON.parse(fs10.readFileSync(filePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return createEmptyStore();
    }
    const obj = parsed;
    if (obj.version !== 1 || !Array.isArray(obj.profiles)) {
      return createEmptyStore();
    }
    const profiles = [];
    const seen = /* @__PURE__ */ new Set();
    for (const rawItem of obj.profiles) {
      const clean = sanitizeStoredProfile(rawItem);
      if (!clean || seen.has(clean.profileKey)) {
        continue;
      }
      seen.add(clean.profileKey);
      profiles.push(clean);
      if (profiles.length >= MAX_LOCAL_ACCOUNT_PROFILES) {
        break;
      }
    }
    const rawActive = typeof obj.activeProfileKey === "string" ? obj.activeProfileKey.trim().toLowerCase() : null;
    const activeProfileKey = rawActive && seen.has(rawActive) ? rawActive : null;
    return {
      version: 1,
      activeProfileKey,
      updatedAtMs: normalizeEpochMs(obj.updatedAtMs),
      profiles
    };
  } catch {
    return createEmptyStore();
  }
}
function upsertLocalAccountProfile(filePath, input, nowMs = Date.now()) {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!email || !email.includes("@")) {
    throw new Error("Valid email address is required for local account profile cache");
  }
  const ts = normalizeEpochMs(nowMs);
  const store = readLocalAccountProfiles(filePath);
  const profileKey = deriveLocalProfileKey(email);
  const existing = store.profiles.find((p) => p.profileKey === profileKey);
  const fallbackName = email.split("@")[0] || email;
  const displayName = typeof input.displayName === "string" && input.displayName.trim().length > 0 ? input.displayName.trim().slice(0, 64) : existing?.displayName ?? fallbackName.slice(0, 64);
  const planTier = typeof input.planTier === "string" && input.planTier.trim().length > 0 ? input.planTier.trim().slice(0, 64) : input.planTier === "" ? "" : existing?.planTier ?? "";
  const alias = input.alias !== void 0 ? sanitizeAlias(input.alias) : existing?.alias ?? "";
  const mode = typeof input.mode === "string" && input.mode.trim().length > 0 ? input.mode.trim().slice(0, 32) : existing?.mode ?? "local_only";
  const nextProfile = {
    profileKey,
    displayName,
    email,
    planTier,
    alias,
    isFamilyAccount: input.isFamilyAccount ?? existing?.isFamilyAccount ?? false,
    mode,
    needsRelogin: input.needsRelogin ?? false,
    syncedAtMs: ts,
    buckets: sanitizeQuotaSlots(input.buckets)
  };
  const nextActiveKey = input.setActive === false ? store.activeProfileKey : profileKey;
  const merged = [
    nextProfile,
    ...store.profiles.filter((p) => p.profileKey !== profileKey)
  ].sort((a, b) => {
    if (b.syncedAtMs !== a.syncedAtMs) {
      return b.syncedAtMs - a.syncedAtMs;
    }
    return a.profileKey === nextActiveKey ? -1 : b.profileKey === nextActiveKey ? 1 : 0;
  });
  let capped = merged.slice(0, MAX_LOCAL_ACCOUNT_PROFILES);
  if (nextActiveKey && !capped.some((p) => p.profileKey === nextActiveKey)) {
    const activeItem = merged.find((p) => p.profileKey === nextActiveKey);
    if (activeItem) {
      capped = [...capped.slice(0, MAX_LOCAL_ACCOUNT_PROFILES - 1), activeItem];
    }
  }
  const nextStore = {
    version: 1,
    activeProfileKey: nextActiveKey && capped.some((p) => p.profileKey === nextActiveKey) ? nextActiveKey : null,
    updatedAtMs: ts,
    profiles: capped
  };
  writeStoreAtomic(filePath, nextStore);
  return nextStore;
}
function setLocalAccountAlias(filePath, profileKey, alias, nowMs = Date.now()) {
  const normalizedKey = profileKey.trim().toLowerCase();
  const store = readLocalAccountProfiles(filePath);
  if (!normalizedKey || !store.profiles.some((p) => p.profileKey === normalizedKey)) {
    return store;
  }
  const cleanAlias = sanitizeAlias(alias);
  const nextStore = {
    version: 1,
    activeProfileKey: store.activeProfileKey,
    updatedAtMs: normalizeEpochMs(nowMs),
    profiles: store.profiles.map((p) => p.profileKey === normalizedKey ? { ...p, alias: cleanAlias } : p)
  };
  writeStoreAtomic(filePath, nextStore);
  return nextStore;
}
function removeLocalAccountProfile(filePath, profileKey, opts) {
  const normalizedKey = profileKey.trim().toLowerCase();
  const store = readLocalAccountProfiles(filePath);
  if (!normalizedKey || !store.profiles.some((p) => p.profileKey === normalizedKey)) {
    return store;
  }
  if (store.activeProfileKey === normalizedKey && opts?.force !== true) {
    throw new Error("Cannot remove the currently active local account profile");
  }
  const nextProfiles = store.profiles.filter((p) => p.profileKey !== normalizedKey);
  const nextStore = {
    version: 1,
    activeProfileKey: store.activeProfileKey === normalizedKey ? null : store.activeProfileKey,
    updatedAtMs: normalizeEpochMs(opts?.nowMs ?? Date.now()),
    profiles: nextProfiles
  };
  writeStoreAtomic(filePath, nextStore);
  return nextStore;
}

// ../core/dist/sync-client.js
var SYNC_PULSE_TARGET_MAX_BYTES = 52e3;
var MAX_CLOCK_OFFSET_MS = 864e5;
var MAX_PULSE_DRAIN_CHUNKS = 10;
var SyncHttpError = class extends Error {
  statusCode;
  errorCode;
  constructor(message, statusCode, errorCode) {
    super(message);
    this.name = "SyncHttpError";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
};
function clampClockOffsetMs(offsetMs) {
  if (!Number.isFinite(offsetMs))
    return 0;
  return Math.max(-MAX_CLOCK_OFFSET_MS, Math.min(MAX_CLOCK_OFFSET_MS, Math.round(offsetMs)));
}
function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function tryParseErrorPayload(response) {
  try {
    const text = await response.clone().text();
    if (!text)
      return null;
    const parsed = JSON.parse(text);
    return {
      error: typeof parsed.error === "string" ? parsed.error : void 0,
      serverTimeMs: typeof parsed.serverTimeMs === "number" && Number.isFinite(parsed.serverTimeMs) ? parsed.serverTimeMs : void 0
    };
  } catch {
    return null;
  }
}
async function signedAuditedFetch(params) {
  const { fullUrl, pathAndQuery } = buildApiUrl(params.ctx.hubApiBaseUrl, params.apiPath);
  const rawBody = params.payload !== void 0 ? JSON.stringify(params.payload) : null;
  const maxRetries = Math.max(0, Math.min(2, params.ctx.maxTransientRetries ?? 1));
  let clockOffsetMs = clampClockOffsetMs(params.ctx.clockOffsetMs ?? 0);
  let clockSkewRetried = false;
  for (let attempt = 0; attempt <= maxRetries + 1; attempt++) {
    const baseNow = params.nowMs !== void 0 && attempt === 0 ? params.nowMs : Date.now();
    const signedTs = baseNow + clockOffsetMs;
    const signed = await signCanonicalRequest({
      privateKey: params.ctx.ed25519PrivateKey,
      deviceId: params.ctx.deviceId,
      method: params.method,
      pathAndQuery,
      rawBody,
      timestampMs: signedTs
    });
    try {
      const fetchRes = await auditedFetch({
        url: fullUrl,
        method: params.method,
        payload: params.payload,
        schema: params.schema,
        headers: { ...signed.headers },
        dryRun: params.dryRun,
        auditFilePath: params.ctx.auditFilePath,
        allowLocalhostHttp: params.ctx.allowLocalhostHttp,
        fetchImpl: params.ctx.fetchImpl,
        timeoutMs: params.timeoutMs ?? params.ctx.timeoutMs ?? 8e3,
        proxyUrl: params.ctx.proxyUrl,
        detectSystemProxy: params.ctx.detectSystemProxy
      });
      if (params.dryRun || !fetchRes.response) {
        return { ...fetchRes, effectiveClockOffsetMs: clockOffsetMs };
      }
      if (fetchRes.response.status === 401 && !clockSkewRetried) {
        const errBody = await tryParseErrorPayload(fetchRes.response);
        if (errBody?.error === "clock_skew" && typeof errBody.serverTimeMs === "number") {
          clockSkewRetried = true;
          const nextOffset = clampClockOffsetMs(errBody.serverTimeMs - Date.now());
          clockOffsetMs = nextOffset;
          try {
            params.ctx.onClockOffsetUpdated?.(nextOffset);
          } catch {
          }
          continue;
        }
      }
      const status = fetchRes.response.status;
      if ((status === 502 || status === 503 || status === 504) && attempt < maxRetries) {
        await sleepMs(200 * (attempt + 1));
        continue;
      }
      return { ...fetchRes, effectiveClockOffsetMs: clockOffsetMs };
    } catch (err) {
      if (err instanceof PrivacyPolicyViolationError || err instanceof RangeError) {
        throw err;
      }
      if (attempt < maxRetries) {
        await sleepMs(200 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw new Error("Signed fetch exhausted retry attempts");
}
function buildApiUrl(baseUrl, apiPath) {
  const cleanBase = baseUrl.trim().replace(/\/+$/, "");
  const cleanPath = apiPath.startsWith("/") ? apiPath : `/${apiPath}`;
  const parsed = new URL(`${cleanBase}${cleanPath}`);
  return {
    fullUrl: parsed.toString(),
    pathAndQuery: `${parsed.pathname}${parsed.search}`
  };
}
async function enrollDeviceWithFamilyHub(params) {
  const { fullUrl } = buildApiUrl(params.hubApiBaseUrl, "/api/v1/agent/enroll");
  const e2eeDeviceLabel = params.deviceLabel && params.deviceLabel.trim().length > 0 && params.kE2ee ? await encryptE2eeBlob(params.kE2ee, { label: params.deviceLabel.trim().slice(0, 64) }, {
    familyId: params.familyId,
    recordType: "device_label",
    deviceId: params.deviceId
  }) : null;
  const payload = {
    enrollmentCode: params.enrollmentCode.trim(),
    deviceId: params.deviceId,
    publicKeySpkiB64: params.publicKeySpkiB64,
    ...e2eeDeviceLabel ? { e2eeDeviceLabel } : {}
  };
  const res = await auditedFetch({
    url: fullUrl,
    method: "POST",
    payload,
    schema: DeviceEnrollRequestSchema,
    dryRun: params.dryRun,
    auditFilePath: params.auditFilePath,
    allowLocalhostHttp: params.allowLocalhostHttp,
    fetchImpl: params.fetchImpl,
    proxyUrl: params.proxyUrl,
    detectSystemProxy: params.detectSystemProxy
  });
  if (params.dryRun) {
    return { enrolled: false, statusCode: null };
  }
  const ok = Boolean(res.response && res.response.ok);
  if (!ok) {
    const status = res.response?.status ?? 0;
    throw new Error(`Device enrollment rejected by Family Hub (HTTP ${status})`);
  }
  return { enrolled: true, statusCode: res.response.status };
}
function packEventsBatchWithinByteCap(baseEnvelopeWithoutEvents, candidates, maxBytes = SYNC_PULSE_TARGET_MAX_BYTES) {
  const baseOverhead = Buffer.byteLength(JSON.stringify({ ...baseEnvelopeWithoutEvents, eventsBatch: [] }), "utf8");
  const packed = [];
  let runningBytes = baseOverhead;
  for (const row of candidates) {
    const itemBytes = Buffer.byteLength(JSON.stringify(row.event), "utf8") + 1;
    if (packed.length > 0 && runningBytes + itemBytes > maxBytes) {
      break;
    }
    if (packed.length === 0 && runningBytes + itemBytes > 63500) {
      break;
    }
    packed.push(row);
    runningBytes += itemBytes;
  }
  return packed;
}
async function sendStatelessSyncPulse(params) {
  const nowMs = params.nowMs ?? Date.now();
  const maxChunkBytes = params.maxBodyBytesPerChunk ?? SYNC_PULSE_TARGET_MAX_BYTES;
  if (!params.ctx || params.mode === "personal_bypass" || params.mode === "local_only" || params.mode === "signed_out" || !params.activeAccountBlindId || !/^[0-9a-f]{64}$/.test(params.activeAccountBlindId)) {
    return {
      skippedPhysicalSilent: true,
      dryRun: Boolean(params.dryRun),
      response: null,
      syncedEventsCount: 0,
      droppedRestrictedCount: 0,
      chunksSent: 0
    };
  }
  const sampledAtMinuteMs = Math.floor(nowMs / 6e4) * 6e4;
  const firstQuotaSample = params.buckets.length > 0 && !params.reportingPaused ? {
    sampledAtMinuteMs,
    buckets: params.buckets.slice(0, 32).map((b) => ({
      bucketId: b.bucketId,
      remainingPpm: b.remainingPpm,
      resetAtMs: b.resetAtMs
    }))
  } : null;
  let totalSynced = 0;
  let totalDroppedRestricted = 0;
  let chunksSent = 0;
  let lastResponse = null;
  let proxyUsed = false;
  for (let chunkIdx = 0; chunkIdx < MAX_PULSE_DRAIN_CHUNKS; chunkIdx++) {
    const isFirstChunk = chunkIdx === 0;
    const rawCandidates = params.reportingPaused ? [] : params.stateDb.dequeuePendingOutboundEvents({
      accountBlindId: params.activeAccountBlindId,
      nowMs,
      limit: 100
    });
    if (!isFirstChunk && rawCandidates.length === 0) {
      break;
    }
    const baseEnvelope = {
      schemaVersion: 2,
      familyId: params.ctx.familyId,
      activeAccountBlindId: params.activeAccountBlindId,
      knownPolicyRevision: params.knownPolicyRevision,
      quotaSample: isFirstChunk ? firstQuotaSample : null,
      leaseAction: isFirstChunk ? params.leaseAction ?? { op: "none" } : { op: "none" },
      ...isFirstChunk && params.ownerSealedModelBlobs && params.ownerSealedModelBlobs.length > 0 && !params.reportingPaused ? { ownerSealedModelBlobs: [...params.ownerSealedModelBlobs] } : {},
      ...isFirstChunk && params.promptCredits ? { promptCredits: params.promptCredits } : {},
      ...isFirstChunk && params.calibrationSamples && params.calibrationSamples.length > 0 && !params.reportingPaused ? { calibrationSamples: [...params.calibrationSamples] } : {},
      ...isFirstChunk && typeof params.knownPriceCatalogVersion === "number" ? { knownPriceCatalogVersion: params.knownPriceCatalogVersion } : {},
      ...params.reportingPaused !== void 0 ? { reportingPaused: params.reportingPaused } : {}
    };
    const packedBatch = packEventsBatchWithinByteCap(baseEnvelope, rawCandidates, maxChunkBytes);
    const pulseBody = SyncPulseRequestSchema.parse({
      ...baseEnvelope,
      eventsBatch: packedBatch.map((q) => q.event)
    });
    try {
      const fetchRes = await signedAuditedFetch({
        ctx: params.ctx,
        method: "POST",
        apiPath: "/api/v1/sync/pulse",
        payload: pulseBody,
        schema: SyncPulseRequestSchema,
        dryRun: params.dryRun,
        nowMs: isFirstChunk ? nowMs : Date.now(),
        timeoutMs: params.ctx.timeoutMs ?? 6e3
      });
      if (fetchRes.proxyUsed)
        proxyUsed = true;
      if (params.dryRun || !fetchRes.response) {
        return {
          skippedPhysicalSilent: false,
          dryRun: true,
          response: null,
          syncedEventsCount: 0,
          droppedRestrictedCount: 0,
          chunksSent: 0
        };
      }
      if (!fetchRes.response.ok) {
        const errBody = await tryParseErrorPayload(fetchRes.response);
        const code = errBody?.error ?? `http_${fetchRes.response.status}`;
        throw new SyncHttpError(`Sync pulse failed with HTTP ${fetchRes.response.status} (${code})`, fetchRes.response.status, code);
      }
      const parsedJson = await fetchRes.response.json();
      const pulseRes = SyncPulseResponseSchema.parse(parsedJson);
      lastResponse = pulseRes;
      chunksSent += 1;
      if (!pulseRes.accountMatched) {
        params.stateDb.purgeAccountOutboundQueue(params.activeAccountBlindId);
        return {
          skippedPhysicalSilent: false,
          dryRun: false,
          response: pulseRes,
          syncedEventsCount: 0,
          droppedRestrictedCount: 0,
          chunksSent,
          proxyUsed
        };
      }
      const droppedIds = pulseRes.droppedRestricted ?? [];
      if (droppedIds.length > 0) {
        params.stateDb.markEventIdsDropped(droppedIds);
        totalDroppedRestricted += droppedIds.length;
      }
      const droppedSet = new Set(droppedIds);
      const remainingToAck = packedBatch.filter((row) => !droppedSet.has(row.eventId));
      const totalAcked = pulseRes.ack.inserted + pulseRes.ack.updated + pulseRes.ack.unchanged;
      if (remainingToAck.length > 0) {
        if (totalAcked === remainingToAck.length || totalAcked === packedBatch.length) {
          params.stateDb.markBatchSynced(remainingToAck);
          totalSynced += remainingToAck.length;
        } else if (pulseRes.accessPolicy === "restricted" && totalAcked === 0 && droppedIds.length === 0) {
          params.stateDb.markEventIdsDropped(remainingToAck.map((r) => r.eventId));
          totalDroppedRestricted += remainingToAck.length;
        } else {
          params.stateDb.markBatchRetryBackoff(remainingToAck, nowMs);
          break;
        }
      }
      if (rawCandidates.length <= packedBatch.length || packedBatch.length === 0) {
        break;
      }
    } catch (err) {
      if (packedBatch.length > 0 && !params.dryRun) {
        params.stateDb.markBatchRetryBackoff(packedBatch, nowMs);
      }
      throw err;
    }
  }
  return {
    skippedPhysicalSilent: false,
    dryRun: false,
    response: lastResponse,
    syncedEventsCount: totalSynced,
    droppedRestrictedCount: totalDroppedRestricted,
    chunksSent,
    proxyUsed
  };
}
async function sendAgentIdentityProbe(params) {
  const payload = AgentIdentityProbeRequestSchema.parse({
    accountBlindId: params.accountBlindId
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/identity-probe",
    payload,
    schema: AgentIdentityProbeRequestSchema,
    nowMs: params.nowMs,
    timeoutMs: params.ctx.timeoutMs ?? 5e3
  });
  const status = res.response?.status ?? 0;
  if (status === 404) {
    return { statusCode: 404, notSupported404: true, response: null };
  }
  if (!res.response || !res.response.ok) {
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    const code = errBody?.error ?? `http_${status}`;
    throw new SyncHttpError(`Identity probe failed (HTTP ${status}: ${code})`, status, code);
  }
  const parsed = AgentIdentityProbeResponseSchema.parse(await res.response.json());
  return { statusCode: status, notSupported404: false, response: parsed };
}
async function sendAgentGrantWithdraw(params) {
  const payload = AgentGrantWithdrawRequestSchema.parse({
    grantId: params.grantId
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/grant-withdraw",
    payload,
    schema: AgentGrantWithdrawRequestSchema,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Grant withdraw failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  const body = await res.response.json();
  return {
    ok: body.ok !== false,
    grantId: body.grantId ?? params.grantId,
    status: body.status ?? "withdrawn"
  };
}
async function fetchAgentSlotQueue(params) {
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "GET",
    apiPath: "/api/v1/agent/slot-queue",
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Fetch slot queue failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  const body = await res.response.json();
  return {
    slotQueue: (body.slotQueue ?? []).map((item) => SlotQueueItemSchema.parse(item)),
    serverTimeMs: typeof body.serverTimeMs === "number" ? body.serverTimeMs : Date.now()
  };
}
async function sendAgentSlotQueueAction(params) {
  const payload = AgentSlotQueueActionRequestSchema.parse({
    op: params.op,
    bucketId: params.bucketId,
    workloadKind: params.workloadKind,
    ...params.durationMinutes !== void 0 ? { durationMinutes: params.durationMinutes } : {},
    ...params.targetLeaseId !== void 0 ? { targetLeaseId: params.targetLeaseId } : {},
    ...params.graceSeconds !== void 0 ? { graceSeconds: params.graceSeconds } : {}
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/slot-queue",
    payload,
    schema: AgentSlotQueueActionRequestSchema,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Slot queue action failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  const body = await res.response.json();
  return {
    ok: body.ok !== false,
    ...typeof body.queueId === "string" ? { queueId: body.queueId } : {},
    slotQueue: (body.slotQueue ?? []).map((item) => SlotQueueItemSchema.parse(item)),
    serverTimeMs: typeof body.serverTimeMs === "number" ? body.serverTimeMs : Date.now()
  };
}
async function sendQuotaOverrideRequest(params) {
  const nowMs = params.nowMs ?? Date.now();
  const e2eeReasonBlob = params.reason && params.reason.trim().length > 0 && params.ctx.kE2ee ? await encryptE2eeBlob(params.ctx.kE2ee, { reason: params.reason.trim().slice(0, 200) }, {
    familyId: params.ctx.familyId,
    recordType: "grant_note",
    grantId: params.grantId,
    accountBlindId: params.accountBlindId,
    windowResetAtMs: params.windowResetAtMs
  }) : null;
  const payload = QuotaOverrideRequestOutboundSchema.parse({
    grantId: params.grantId,
    familyId: params.ctx.familyId,
    accountBlindId: params.accountBlindId,
    bucketId: params.bucketId,
    windowResetAtMs: params.windowResetAtMs,
    requestedExtraPpm: params.requestedExtraPpm,
    e2eeReasonBlob
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/grant-request",
    payload,
    schema: QuotaOverrideRequestOutboundSchema,
    dryRun: params.dryRun,
    nowMs
  });
  if (params.dryRun) {
    return { requested: false, grantId: params.grantId };
  }
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Quota override request failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  return { requested: true, grantId: params.grantId };
}
async function sendSignedSelfErase(params) {
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "DELETE",
    apiPath: "/api/v1/agent/self-erase",
    nowMs: params.nowMs
  });
  const ok = Boolean(res.response && res.response.ok);
  return {
    remoteErased: ok,
    statusCode: res.response?.status ?? null
  };
}
async function sendAgentGrantVote(params) {
  const payload = AgentGrantVoteRequestSchema.parse({
    familyId: params.ctx.familyId,
    grantId: params.grantId,
    voterAccountBlindId: params.voterAccountBlindId,
    vote: params.vote
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/grant-vote",
    payload,
    schema: AgentGrantVoteRequestSchema,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Grant vote failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  return await res.response.json();
}
async function fetchAgentGrants(params) {
  const queryPath = `/api/v1/agent/grants?accountBlindId=${encodeURIComponent(params.accountBlindId)}`;
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "GET",
    apiPath: queryPath,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Fetch grants failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  const body = await res.response.json();
  return (body.grants ?? []).map((g) => PendingGrantSummarySchema.parse(g));
}
async function fetchAgentChatRooms(params) {
  const queryPath = `/api/v1/agent/chat/rooms?accountBlindId=${encodeURIComponent(params.accountBlindId)}`;
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "GET",
    apiPath: queryPath,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Fetch chat rooms failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  return await res.response.json();
}
async function createAgentChatRoom(params) {
  const payload = AgentChatRoomCreateSchema.parse({
    familyId: params.ctx.familyId,
    roomId: params.roomId,
    creatorAccountBlindId: params.creatorAccountBlindId,
    e2eeRoomNameBlob: params.e2eeRoomNameBlob,
    memberAccountBlindIds: params.memberAccountBlindIds
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/chat/rooms",
    payload,
    schema: AgentChatRoomCreateSchema,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Create chat room failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  return await res.response.json();
}
async function fetchAgentChatMessages(params) {
  const lim = Math.min(100, Math.max(1, params.limit ?? 50));
  const queryPath = `/api/v1/agent/chat/messages?roomId=${encodeURIComponent(params.roomId)}&accountBlindId=${encodeURIComponent(params.accountBlindId)}&limit=${lim}`;
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "GET",
    apiPath: queryPath,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Fetch chat messages failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  const body = await res.response.json();
  return body.messages ?? [];
}
async function sendAgentChatMessage(params) {
  const sentAtMs = params.sentAtMs ?? Date.now();
  const payload = AgentChatMessageCreateSchema.parse({
    familyId: params.ctx.familyId,
    roomId: params.roomId,
    msgId: params.msgId,
    senderAccountBlindId: params.senderAccountBlindId,
    msgKind: params.msgKind ?? "text",
    e2eeBodyBlob: params.e2eeBodyBlob,
    sentAtMs
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/chat/messages",
    payload,
    schema: AgentChatMessageCreateSchema,
    nowMs: sentAtMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Send chat message failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  return await res.response.json();
}
async function issueAgentWebHandoff(params) {
  const payload = AgentWebHandoffRequestSchema.parse({
    familyId: params.ctx.familyId,
    accountBlindId: params.accountBlindId
  });
  const res = await signedAuditedFetch({
    ctx: params.ctx,
    method: "POST",
    apiPath: "/api/v1/agent/web-handoff",
    payload,
    schema: AgentWebHandoffRequestSchema,
    nowMs: params.nowMs
  });
  if (!res.response || !res.response.ok) {
    const status = res.response?.status ?? 0;
    const errBody = res.response ? await tryParseErrorPayload(res.response) : null;
    throw new SyncHttpError(`Issue web handoff failed (HTTP ${status})`, status, errBody?.error ?? `http_${status}`);
  }
  return await res.response.json();
}
var FamilyHibernatingWsClient = class {
  ws = null;
  keepaliveTimer = null;
  reconnectTimer = null;
  reconnectAttempt = 0;
  closedExplicitly = false;
  lastConnectArgs = null;
  get isConnected() {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }
  async connect(ctx, activeAccountBlindId, callbacks, opts) {
    this.disconnect();
    this.closedExplicitly = false;
    this.reconnectAttempt = 0;
    const autoReconnect = opts?.autoReconnect ?? true;
    this.lastConnectArgs = {
      ctx,
      activeAccountBlindId,
      callbacks,
      autoReconnect
    };
    return this.openSocketOnce(ctx, activeAccountBlindId, callbacks, autoReconnect);
  }
  async openSocketOnce(ctx, activeAccountBlindId, callbacks, autoReconnect) {
    const wsBase = ctx.hubApiBaseUrl.trim().replace(/^https:/i, "wss:").replace(/^http:/i, "ws:").replace(/\/+$/, "");
    const nowMs = Date.now() + clampClockOffsetMs(ctx.clockOffsetMs ?? 0);
    const pathOnly = "/api/v1/sync/ws";
    const signed = await signCanonicalRequest({
      privateKey: ctx.ed25519PrivateKey,
      deviceId: ctx.deviceId,
      method: "GET",
      pathAndQuery: pathOnly,
      rawBody: null,
      timestampMs: nowMs
    });
    const targetUrl = `${wsBase}${pathOnly}`;
    const { sanitizedOriginAndPath, endpointPath } = validateOutboundTargetUrl(targetUrl, { allowLocalhostHttp: ctx.allowLocalhostHttp });
    if (typeof globalThis.WebSocket !== "function") {
      return false;
    }
    const logWsAudit = (event, statusCode) => {
      try {
        recordOutboundAudit({
          timestampMs: Date.now(),
          method: "WS",
          url: sanitizedOriginAndPath,
          endpointPath,
          byteLength: 0,
          dryRun: false,
          statusCode,
          schemaValidated: true,
          payload: {
            event,
            accountBlindId: activeAccountBlindId,
            deviceId: signed.headers["X-Agy-Device-Id"]
          }
        }, { auditFilePath: ctx.auditFilePath });
      } catch {
      }
    };
    return new Promise((resolve) => {
      let settled = false;
      let everOpened = false;
      let closedHandled = false;
      try {
        const authTokenB64 = Buffer.from(JSON.stringify({
          d: signed.headers["X-Agy-Device-Id"],
          t: signed.headers["X-Agy-Timestamp"],
          n: signed.headers["X-Agy-Nonce"],
          s: signed.headers["X-Agy-Signature"],
          a: activeAccountBlindId
        }), "utf8").toString("base64url");
        const socket = new WebSocket(sanitizedOriginAndPath, [
          "agy-fc-ws-v1",
          `auth.${authTokenB64}`
        ]);
        this.ws = socket;
        socket.addEventListener("open", () => {
          everOpened = true;
          this.reconnectAttempt = 0;
          logWsAudit("ws_hibernation_open", 101);
          this.keepaliveTimer = setInterval(() => {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
              this.ws.send("ping");
            }
          }, 45e3);
          this.keepaliveTimer.unref?.();
          if (!settled) {
            settled = true;
            resolve(true);
          }
        });
        socket.addEventListener("message", (ev) => {
          const text = typeof ev.data === "string" ? ev.data : "";
          if (!text || text === "pong") {
            return;
          }
          try {
            const msg = JSON.parse(text);
            if (msg.type === "LEASE_UPDATED" && Array.isArray(msg.peerActiveLeases)) {
              const leases = msg.peerActiveLeases.map((l) => ActiveLeaseSchema.parse(l));
              callbacks.onLeaseUpdated?.(leases);
            } else if (msg.type === "POLICY_UPDATED" && typeof msg.policyRevision === "number") {
              const budgets = Array.isArray(msg.myBucketBudgets) ? msg.myBucketBudgets.map((b) => MemberBucketBudgetViewSchema.parse(b)) : void 0;
              callbacks.onPolicyUpdated?.({
                policyRevision: msg.policyRevision,
                myBucketBudgets: budgets
              });
            } else if ((msg.type === "GRANT_REQUEST_CREATED" || msg.type === "GRANT_VOTE_UPDATED" || msg.type === "GRANT_DECIDED") && msg.grant) {
              callbacks.onGrantEvent?.({
                eventType: msg.type,
                grant: PendingGrantSummarySchema.parse(msg.grant)
              });
            } else if (msg.type === "CHAT_MESSAGE_CREATED" && typeof msg.roomId === "string" && msg.message) {
              callbacks.onChatMessage?.({
                roomId: msg.roomId,
                message: msg.message
              });
            } else if (msg.type === "RECONCILIATION_ALERT" && Array.isArray(msg.reconciliation)) {
              callbacks.onReconciliationAlert?.(msg.reconciliation.map((r) => ReconciliationBucketStatusSchema.parse(r)));
            } else if (msg.type === "SLOT_QUEUE_UPDATED" && Array.isArray(msg.slotQueue)) {
              callbacks.onSlotQueueUpdated?.(msg.slotQueue.map((item) => SlotQueueItemSchema.parse(item)));
            }
          } catch {
          }
        });
        const handleClose = (isError) => {
          if (closedHandled)
            return;
          closedHandled = true;
          this.cleanupKeepalive();
          this.ws = null;
          logWsAudit(everOpened ? "ws_hibernation_close" : isError ? "ws_hibernation_error" : "ws_hibernation_close", null);
          if (!settled) {
            settled = true;
            resolve(false);
          }
          if (!this.closedExplicitly) {
            callbacks.onDisconnect?.();
            if (autoReconnect && this.lastConnectArgs) {
              this.scheduleReconnect();
            }
          }
        };
        socket.addEventListener("error", () => handleClose(true));
        socket.addEventListener("close", () => handleClose(false));
      } catch {
        logWsAudit("ws_hibernation_error", null);
        this.disconnect();
        resolve(false);
      }
    });
  }
  scheduleReconnect() {
    if (this.closedExplicitly || this.reconnectTimer || !this.lastConnectArgs) {
      return;
    }
    const delayMs = Math.min(6e4, 2e3 * Math.pow(2, Math.min(5, this.reconnectAttempt)));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.closedExplicitly || !this.lastConnectArgs)
        return;
      const args = this.lastConnectArgs;
      void this.openSocketOnce(args.ctx, args.activeAccountBlindId, args.callbacks, args.autoReconnect);
    }, delayMs);
    this.reconnectTimer.unref?.();
  }
  cleanupKeepalive() {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }
  cleanupTimers() {
    this.cleanupKeepalive();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
  disconnect() {
    this.closedExplicitly = true;
    this.lastConnectArgs = null;
    this.cleanupTimers();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
      }
      this.ws = null;
    }
  }
};

// ../core/dist/runtime.js
import { randomUUID as randomUUID2 } from "node:crypto";
import fs11 from "node:fs";
import os5 from "node:os";
import path10 from "node:path";
var MAX_CHAT_PLAINTEXT_CHARS = 1e3;
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var HEX64_RE = /^[0-9a-f]{64}$/;
function isValidUrlString(val) {
  if (typeof val !== "string" || !val.trim())
    return false;
  try {
    new URL(val);
    return true;
  } catch {
    return false;
  }
}
function normalizeRuntimeLeaseAction(input, buckets) {
  if (!input || input.op === "none") {
    return { op: "none" };
  }
  const defaultBucket = buckets.find((b) => b.bucketId === "3p-5h")?.bucketId ?? buckets.find((b) => b.window === "5h")?.bucketId ?? "3p-5h";
  if (input.op === "release") {
    return {
      op: "release",
      ...input.leaseId ? { leaseId: input.leaseId } : {},
      ...input.bucketId ? { bucketId: input.bucketId } : {}
    };
  }
  const estimatedTokens = "estimatedTokens" in input && typeof input.estimatedTokens === "number" ? input.estimatedTokens : void 0;
  const estBurnPpmPerMin = typeof input.estBurnPpmPerMin === "number" && Number.isFinite(input.estBurnPpmPerMin) ? Math.max(0, Math.round(input.estBurnPpmPerMin)) : estimatedTokens && estimatedTokens > 0 ? Math.max(1e3, Math.min(1e5, Math.round(estimatedTokens / 100))) : 0;
  return {
    op: input.op,
    leaseId: input.leaseId ?? randomUUID2(),
    bucketId: input.bucketId ?? defaultBucket,
    workloadKind: input.workloadKind ?? "heavy_swarm",
    estBurnPpmPerMin,
    ...typeof input.ttlMs === "number" ? { ttlMs: input.ttlMs } : {},
    ...typeof input.expiresAtMs === "number" ? { expiresAtMs: input.expiresAtMs } : {},
    ...input.e2eeHintBlob !== void 0 ? { e2eeHintBlob: input.e2eeHintBlob } : {}
  };
}
function createInitialQuotaSnapshot(config) {
  const nowMs = Date.now();
  return QuotaStateSnapshotSchema.parse({
    schemaVersion: 2,
    locale: config.locale,
    updatedAtMs: nowMs,
    quotaUpdatedAtMs: nowMs,
    grantsUpdatedAtMs: null,
    lsVersion: null,
    mode: config.familyId && config.hubApiBaseUrl ? "signed_out" : "local_only",
    activeAccountBlindId: null,
    confirmedAccountFingerprint: null,
    pendingSwitch: false,
    storageUnverified: false,
    reportingPaused: config.reportingPaused,
    inFlightReservedPpm: 0,
    promptCreditsUnexpectedDrop: false,
    previousAvailablePromptCredits: null,
    zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
    economyTargetModel: config.economyTargetModel,
    swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
    softWarn80Ppm: config.softWarn80Ppm,
    sprintWarn95Ppm: config.sprintWarn95Ppm,
    hardBlock100Ppm: config.hardBlock100Ppm,
    runawayLoopHardCapPpm: config.runawayLoopHardCapPpm,
    ...config.quietHours ? { quietHours: config.quietHours } : {},
    composerHudEnabled: config.composerHudEnabled,
    composerLocalStatsEnabled: config.composerLocalStatsEnabled,
    composerCoexistCompact: config.composerCoexistCompact,
    sidebarAccountSwitcherEnabled: config.sidebarAccountSwitcherEnabled,
    votePopupEnabled: config.votePopupEnabled,
    credits: null,
    buckets: [],
    myBucketBudgets: [],
    peerActiveLeases: [],
    reconciliation: [],
    pendingGrants: [],
    slotQueue: [],
    unreadChatCount: 0,
    syncHealth: {
      lastSuccessAtMs: null,
      lastAttemptAtMs: null,
      lastErrorCode: null,
      pendingQueueCount: 0,
      consecutiveFailures: 0,
      clockOffsetMs: config.clockOffsetMs,
      proxyActive: Boolean(config.proxyUrl)
    },
    lsSchemaHealth: getGlobalLsSchemaHealth(),
    bindingBucketId: null,
    geminiFallbackHint: null,
    spikeAlert: null,
    swarmTreeRollups: [],
    configWarning: config.lastConfigSalvageWarning ?? null
  });
}
var FamilyControlRuntime = class {
  pluginDataDir;
  configPath;
  snapshotPath;
  accountProfilesPath;
  auditFilePath;
  opts;
  vault;
  stateDbInstance = null;
  wsClient = new FamilyHibernatingWsClient();
  cachedCrypto = null;
  knownPolicyRevision = 0;
  lastLocalPruneAtMs = 0;
  wsConnectedAccountBlindId = null;
  constructor(options) {
    this.opts = options;
    this.pluginDataDir = path10.resolve(options.pluginDataDir);
    ensureDirSync(this.pluginDataDir);
    this.configPath = path10.join(this.pluginDataDir, "config.json");
    this.snapshotPath = path10.join(this.pluginDataDir, "quota-state.json");
    this.accountProfilesPath = path10.join(this.pluginDataDir, "account-profiles.json");
    const env = options.env ?? process.env;
    const effectiveEnv = options.localAppDataDir ? { ...env, LOCALAPPDATA: options.localAppDataDir } : env;
    this.auditFilePath = resolveDefaultOutboundAuditLogPath(effectiveEnv);
    this.vault = options.vaultProvider ?? getDefaultVaultProvider();
  }
  getStateDb() {
    if (!this.stateDbInstance) {
      this.stateDbInstance = new LocalStateDatabase(this.pluginDataDir);
    }
    return this.stateDbInstance;
  }
  close() {
    this.stopRealtimeWs();
    this.cachedCrypto = null;
    if (this.stateDbInstance) {
      this.stateDbInstance.close();
      this.stateDbInstance = null;
    }
  }
  getLsOptions() {
    return {
      env: this.opts.env ?? process.env,
      userHomeDir: this.opts.userHomeDir,
      appDataDir: this.opts.appDataDir,
      localAppDataDir: this.opts.localAppDataDir,
      fetchImpl: this.opts.fetchImpl
    };
  }
  /**
   * Loads `config.json` strictly, backing up to `config.json.bak` and salvaging critical binding fields
   * (`deviceId`, `familyId`, `hubApiBaseUrl`, etc.) with a visible warning instead of silently unbinding (`B-20`)!
   */
  loadOrCreateConfig() {
    if (fs11.existsSync(this.configPath)) {
      try {
        const raw = JSON.parse(fs11.readFileSync(this.configPath, "utf8"));
        const parsed = LocalConfigSchema.parse(raw);
        if (parsed.knownPolicyRevision > this.knownPolicyRevision) {
          this.knownPolicyRevision = parsed.knownPolicyRevision;
        }
        return parsed;
      } catch (err) {
        try {
          safeCopyFileSync(this.configPath, `${this.configPath}.bak`);
        } catch {
        }
        let rawObj = null;
        try {
          const parsedAny = JSON.parse(fs11.readFileSync(this.configPath, "utf8"));
          if (parsedAny && typeof parsedAny === "object" && !Array.isArray(parsedAny)) {
            rawObj = parsedAny;
          }
        } catch {
          rawObj = null;
        }
        const salvagedDeviceId = typeof rawObj?.deviceId === "string" && UUID_RE.test(rawObj.deviceId) ? rawObj.deviceId : randomUUID2();
        const salvagedFamilyId = typeof rawObj?.familyId === "string" && UUID_RE.test(rawObj.familyId) ? rawObj.familyId : null;
        const salvagedHubUrl = isValidUrlString(rawObj?.hubApiBaseUrl) ? rawObj.hubApiBaseUrl : null;
        const salvagedDashUrl = isValidUrlString(rawObj?.dashboardBaseUrl) ? rawObj.dashboardBaseUrl : null;
        const salvagedLocale = rawObj?.locale === "en" ? "en" : "zh-CN";
        const salvagedPersonal = Array.isArray(rawObj?.personalAccountBlindIds) ? rawObj.personalAccountBlindIds.filter((x) => typeof x === "string" && HEX64_RE.test(x)).slice(0, 32) : [];
        const salvagedKnownFamily = Array.isArray(rawObj?.knownFamilyAccountBlindIds) ? rawObj.knownFamilyAccountBlindIds.filter((x) => typeof x === "string" && HEX64_RE.test(x)).slice(0, 16) : [];
        const salvagedProxyUrl = typeof rawObj?.proxyUrl === "string" && rawObj.proxyUrl.length <= 256 ? rawObj.proxyUrl : null;
        const errSummary = err instanceof Error ? err.message.slice(0, 120) : "schema_validation_failed";
        const warningMsg = `config.json salvaged (backup saved to config.json.bak): ${errSummary}`.slice(0, 256);
        const salvaged = LocalConfigSchema.parse({
          schemaVersion: 2,
          locale: salvagedLocale,
          deviceId: salvagedDeviceId,
          familyId: salvagedFamilyId,
          hubApiBaseUrl: salvagedHubUrl,
          dashboardBaseUrl: salvagedDashUrl,
          personalAccountBlindIds: salvagedPersonal,
          knownFamilyAccountBlindIds: salvagedKnownFamily,
          proxyUrl: salvagedProxyUrl,
          lastConfigSalvageWarning: warningMsg
        });
        atomicWriteFileSync(this.configPath, JSON.stringify(salvaged, null, 2));
        return salvaged;
      }
    }
    const fresh = LocalConfigSchema.parse({
      schemaVersion: 2,
      deviceId: randomUUID2()
    });
    atomicWriteFileSync(this.configPath, JSON.stringify(fresh, null, 2));
    return fresh;
  }
  saveConfig(config) {
    const validated = LocalConfigSchema.parse(config);
    atomicWriteFileSync(this.configPath, JSON.stringify(validated, null, 2));
  }
  async getSnapshot() {
    if (fs11.existsSync(this.snapshotPath)) {
      try {
        const raw = JSON.parse(fs11.readFileSync(this.snapshotPath, "utf8"));
        if (raw && typeof raw === "object" && raw.locale === void 0) {
          const cfg = this.loadOrCreateConfig();
          return QuotaStateSnapshotSchema.parse({ ...raw, locale: cfg.locale });
        }
        return QuotaStateSnapshotSchema.parse(raw);
      } catch {
      }
    }
    const config = this.loadOrCreateConfig();
    const initial = createInitialQuotaSnapshot(config);
    atomicWriteFileSync(this.snapshotPath, JSON.stringify(initial, null, 2));
    return initial;
  }
  saveSnapshot(snapshot) {
    const validated = QuotaStateSnapshotSchema.parse(snapshot);
    atomicWriteFileSync(this.snapshotPath, JSON.stringify(validated, null, 2));
    return validated;
  }
  invalidateCryptoCache() {
    this.cachedCrypto = null;
  }
  getEffectivePriceCatalog() {
    const persisted = loadDynamicPriceCatalog(this.pluginDataDir);
    if (!persisted || persisted.entries.length === 0) {
      return { version: 0, entries: DEFAULT_PRICE_CATALOG };
    }
    return {
      version: persisted.version,
      entries: mergePriceCatalog(persisted.entries, DEFAULT_PRICE_CATALOG)
    };
  }
  /**
   * Loads and caches unwrapped non-extractable `CryptoKey`s in process memory (`B-31`)
   * so repeated refresh/vote/chat calls do not re-spawn Win32 DPAPI PowerShell!
   */
  async loadCryptoMaterial(config) {
    const cacheKey = `${config.familyId ?? "local"}:${config.deviceId}`;
    let mat = this.cachedCrypto && this.cachedCrypto.cacheKey === cacheKey ? this.cachedCrypto : null;
    if (!mat) {
      if (config.familyId) {
        const secrets = this.vault.loadFamilyVault(config.familyId);
        if (secrets) {
          const derived = await deriveSubkeysFromMasterKey(secrets.kMasterRaw, config.familyId);
          const devicePseudonymKey = await deriveDevicePseudonymKey(derived.kSess, config.deviceId);
          const edPriv = await importEd25519PrivateKeyFromPkcs8(secrets.ed25519PrivateKeyPkcs8);
          derived.zeroizeMasterKey();
          secrets.kMasterRaw.fill(0);
          secrets.ed25519PrivateKeyPkcs8.fill(0);
          mat = {
            cacheKey,
            kBlind: derived.kBlind,
            kE2ee: derived.kE2ee,
            kChatBase: derived.kChatBase,
            devicePseudonymKey,
            ed25519PrivateKey: edPriv
          };
          this.cachedCrypto = mat;
        }
      }
      if (!mat) {
        const localMasterSeed = await sha256Bytes(`agy-fc-local-only-seed-v1:${config.deviceId}`);
        const localDerived = await deriveSubkeysFromMasterKey(localMasterSeed, config.deviceId);
        const devicePseudonymKey = await deriveDevicePseudonymKey(localDerived.kSess, config.deviceId);
        localDerived.zeroizeMasterKey();
        mat = {
          cacheKey,
          kBlind: null,
          kE2ee: null,
          kChatBase: null,
          devicePseudonymKey,
          ed25519PrivateKey: null
        };
        this.cachedCrypto = mat;
      }
    }
    const syncCtx = config.familyId && config.hubApiBaseUrl && mat.ed25519PrivateKey ? {
      hubApiBaseUrl: config.hubApiBaseUrl,
      familyId: config.familyId,
      deviceId: config.deviceId,
      ed25519PrivateKey: mat.ed25519PrivateKey,
      kE2ee: mat.kE2ee,
      auditFilePath: this.auditFilePath,
      allowLocalhostHttp: this.opts.allowLocalhostHttp,
      fetchImpl: this.opts.fetchImpl,
      clockOffsetMs: config.clockOffsetMs,
      proxyUrl: config.proxyUrl,
      onClockOffsetUpdated: (nextOffsetMs) => {
        const latest = this.loadOrCreateConfig();
        if (latest.clockOffsetMs !== nextOffsetMs) {
          this.saveConfig({ ...latest, clockOffsetMs: nextOffsetMs });
        }
      }
    } : null;
    return {
      kBlind: mat.kBlind,
      kE2ee: mat.kE2ee,
      kChatBase: mat.kChatBase,
      devicePseudonymKey: mat.devicePseudonymKey,
      syncCtx
    };
  }
  async startRealtimeWs(callbacks) {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || snap.mode !== "authorized_family" || snap.pendingSwitch) {
      this.stopRealtimeWs();
      return false;
    }
    if (this.wsClient.isConnected && this.wsConnectedAccountBlindId === snap.activeAccountBlindId) {
      return true;
    }
    this.wsConnectedAccountBlindId = snap.activeAccountBlindId;
    return this.wsClient.connect(cryptoMat.syncCtx, snap.activeAccountBlindId, {
      onLeaseUpdated: (leases) => {
        void this.getSnapshot().then((s) => this.saveSnapshot({ ...s, peerActiveLeases: leases }));
        callbacks?.onLeaseUpdated?.(leases);
      },
      onPolicyUpdated: (data) => {
        this.knownPolicyRevision = Math.max(this.knownPolicyRevision, data.policyRevision);
        if (data.myBucketBudgets) {
          void this.getSnapshot().then((s) => this.saveSnapshot({ ...s, myBucketBudgets: data.myBucketBudgets }));
        }
        callbacks?.onPolicyUpdated?.(data);
      },
      onGrantEvent: (data) => {
        void this.getSnapshot().then((s) => {
          const existing = (s.pendingGrants ?? []).filter((g) => g.grantId !== data.grant.grantId);
          const next = data.grant.status === "pending" ? [data.grant, ...existing] : existing;
          this.saveSnapshot({
            ...s,
            pendingGrants: next,
            grantsUpdatedAtMs: Date.now()
          });
        });
        callbacks?.onGrantEvent?.(data);
      },
      onChatMessage: (data) => {
        void this.getSnapshot().then((s) => this.saveSnapshot({
          ...s,
          unreadChatCount: (s.unreadChatCount ?? 0) + 1
        }));
        callbacks?.onChatMessage?.(data);
      },
      onReconciliationAlert: (rec) => {
        void this.getSnapshot().then((s) => this.saveSnapshot({ ...s, reconciliation: rec }));
        callbacks?.onReconciliationAlert?.(rec);
      },
      onSlotQueueUpdated: (queue) => {
        void this.getSnapshot().then((s) => this.saveSnapshot({ ...s, slotQueue: queue }));
        callbacks?.onSlotQueueUpdated?.(queue);
      },
      onDisconnect: () => {
        callbacks?.onDisconnect?.();
      }
    }, { autoReconnect: true });
  }
  stopRealtimeWs() {
    this.wsConnectedAccountBlindId = null;
    this.wsClient.disconnect();
  }
  get isRealtimeWsConnected() {
    return this.wsClient.isConnected;
  }
  /**
   * Builds owner-only ECDH P-256 sealed per-model usage summaries (`s1.*`) from local_hourly_rollups.
   * Contains ONLY model names + token/cost aggregates — ZERO prompts, ZERO timestamps, ZERO paths.
   */
  async buildOwnerSealedModelBlobs(params) {
    const dayKey = new Date(params.nowMs).toISOString().slice(0, 10);
    const dayStartMs = Date.parse(`${dayKey}T00:00:00.000Z`);
    const rows = params.stateDb.db.prepare(`SELECT bucket_id, model_normalized, SUM(steps_count) AS steps, SUM(total_tokens) AS tokens, SUM(cost_micro_usd) AS cost
         FROM local_hourly_rollups
         WHERE account_blind_id = ? AND hour_key_ms >= ?
         GROUP BY bucket_id, model_normalized`).all(params.accountBlindId, dayStartMs);
    const byBucket = /* @__PURE__ */ new Map();
    for (const r of rows) {
      if (!r.bucket_id || isFlowBucket(r.bucket_id))
        continue;
      const map = byBucket.get(r.bucket_id) ?? {};
      map[r.model_normalized] = {
        steps: Number(r.steps) || 0,
        totalTokens: Number(r.tokens) || 0,
        costMicroUsd: Number(r.cost) || 0
      };
      byBucket.set(r.bucket_id, map);
    }
    const out = [];
    for (const [bucketId, models] of byBucket.entries()) {
      const sealedModelBlob = await sealForOwnerPublicKey(params.adminPublicKeySpkiB64, { models }, {
        familyId: params.familyId,
        recordType: "owner_model_summary",
        accountBlindId: params.accountBlindId,
        bucketId,
        scopeKey: dayKey
      });
      out.push({
        scopeType: "daily",
        scopeKey: dayKey,
        bucketId,
        sealedModelBlob
      });
    }
    return out;
  }
  /**
   * Executes a full non-blocking local LS quota probe, identity verification (`B-08`/`B-18`),
   * dual-bucket incremental transcript scan (`B-12`), calibration/burn-rate/spike computation,
   * atomic `quota-state.json` write, and stateless HTTP `/api/v1/sync/pulse`
   * (strictly skipped with 0 network traffic in `PersonalBypass` / `LocalOnly`!).
   */
  async refreshNow(opts) {
    let config = this.loadOrCreateConfig();
    const prevSnapshot = await this.getSnapshot();
    const lsOpts = this.getLsOptions();
    const cryptoMat = await this.loadCryptoMaterial(config);
    const stateDb = this.getStateDb();
    const nowMs = Date.now();
    const effectiveCatalog = this.getEffectivePriceCatalog();
    if (nowMs - this.lastLocalPruneAtMs > 24 * 36e5) {
      this.lastLocalPruneAtMs = nowMs;
      try {
        stateDb.pruneOldLocalRollups(nowMs);
        stateDb.pruneSyncedOutboundQueue(nowMs);
      } catch {
      }
    }
    const conn = await discoverLocalLanguageServer(lsOpts);
    let lsVersion = conn?.lsVersion ?? prevSnapshot.lsVersion;
    let buckets = prevSnapshot.buckets;
    let credits = prevSnapshot.credits;
    let mode = config.familyId && config.hubApiBaseUrl ? prevSnapshot.mode : "local_only";
    let activeAccountBlindId = prevSnapshot.activeAccountBlindId;
    let confirmedFingerprint = prevSnapshot.confirmedAccountFingerprint;
    let pendingSwitch = prevSnapshot.pendingSwitch;
    let storageUnverified = prevSnapshot.storageUnverified ?? false;
    let localProfileEmail = null;
    let localProfileDisplayName = null;
    if (conn) {
      try {
        const userStatus = await getUserStatusAndBlindIdentity(conn, {
          kBlind: cryptoMat.kBlind,
          personalAccountBlindIds: config.personalAccountBlindIds,
          lsOptions: lsOpts,
          onLocalIdentityResolved: (identity) => {
            localProfileEmail = identity.email;
            localProfileDisplayName = identity.displayName;
          }
        });
        credits = userStatus.credits;
        storageUnverified = userStatus.storageUnverified;
        if (!userStatus.signedIn || !userStatus.accountBlindId) {
          mode = config.familyId && config.hubApiBaseUrl ? "signed_out" : "local_only";
          activeAccountBlindId = null;
          confirmedFingerprint = null;
          pendingSwitch = false;
          this.stopRealtimeWs();
        } else {
          activeAccountBlindId = userStatus.accountBlindId;
          confirmedFingerprint = userStatus.storageConfirmedFingerprint;
          pendingSwitch = !userStatus.storageUnverified && !canRecordQuota({
            pendingSwitch: false,
            lsAccountBlindId: userStatus.localIdentityFingerprint,
            confirmedStorageAccountBlindId: userStatus.storageConfirmedFingerprint
          });
          if (!config.familyId || !config.hubApiBaseUrl) {
            mode = "local_only";
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
          } else if (userStatus.isPreRegisteredPersonalBypass) {
            mode = "personal_bypass";
            this.stopRealtimeWs();
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
          } else {
            const knownFamilySet = new Set(config.knownFamilyAccountBlindIds.map((id) => id.toLowerCase()));
            const normalizedBlind = activeAccountBlindId.toLowerCase();
            if (knownFamilySet.has(normalizedBlind)) {
              if (mode === "local_only" || mode === "signed_out" || mode === "personal_bypass") {
                mode = "authorized_family";
              }
            } else if (cryptoMat.syncCtx && !opts?.dryRunSync) {
              try {
                const probeRes = await sendAgentIdentityProbe({
                  ctx: cryptoMat.syncCtx,
                  accountBlindId: normalizedBlind,
                  nowMs
                });
                if (probeRes.response) {
                  if (!probeRes.response.accountMatched) {
                    mode = "personal_bypass";
                    this.stopRealtimeWs();
                    stateDb.purgeAccountOutboundQueue(normalizedBlind);
                    stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
                    const nextPersonal = Array.from(/* @__PURE__ */ new Set([...config.personalAccountBlindIds, normalizedBlind])).slice(0, 32);
                    config = { ...config, personalAccountBlindIds: nextPersonal };
                    this.saveConfig(config);
                  } else {
                    mode = probeRes.response.accessPolicy === "restricted" ? "restricted_family" : "authorized_family";
                    const nextKnown = Array.from(/* @__PURE__ */ new Set([...config.knownFamilyAccountBlindIds, normalizedBlind])).slice(0, 16);
                    config = { ...config, knownFamilyAccountBlindIds: nextKnown };
                    this.saveConfig(config);
                  }
                } else if (probeRes.notSupported404) {
                  if (mode === "local_only" || mode === "signed_out" || mode === "personal_bypass") {
                    mode = "authorized_family";
                  }
                }
              } catch {
                if (mode === "local_only" || mode === "signed_out" || mode === "personal_bypass") {
                  mode = "authorized_family";
                }
              }
            } else if (mode === "local_only" || mode === "signed_out" || mode === "personal_bypass") {
              mode = "authorized_family";
            }
            if ((mode === "authorized_family" || mode === "restricted_family") && !pendingSwitch) {
              stateDb.recordAccountTimelineTransition(activeAccountBlindId, nowMs);
            }
          }
        }
        if (!pendingSwitch) {
          buckets = await retrieveUserQuotaSummary(conn, {
            ...lsOpts,
            nowMs
          });
        }
      } catch {
      }
    } else {
      const cliBuckets = await probeQuotaViaAgyCli(lsOpts);
      if (cliBuckets && cliBuckets.length > 0) {
        buckets = cliBuckets;
      }
    }
    const prevCreditsAvailable = prevSnapshot.activeAccountBlindId === activeAccountBlindId ? prevSnapshot.credits?.availablePromptCredits ?? prevSnapshot.previousAvailablePromptCredits ?? null : null;
    const currCreditsAvailable = credits?.availablePromptCredits ?? null;
    const promptCreditsUnexpectedDrop = typeof prevCreditsAvailable === "number" && typeof currCreditsAvailable === "number" && Number.isFinite(prevCreditsAvailable) && Number.isFinite(currCreditsAvailable) && currCreditsAvailable < prevCreditsAvailable;
    const windowResetByBucketId = /* @__PURE__ */ new Map();
    const activeBucketIds = /* @__PURE__ */ new Set();
    for (const b of buckets) {
      if (isFlowBucket(b.bucketId))
        continue;
      activeBucketIds.add(b.bucketId);
      if (b.resetAtMs !== null) {
        windowResetByBucketId.set(b.bucketId, b.resetAtMs);
      }
    }
    const swarmTopo = await inspectActiveConversationsAndSwarmTree({
      conn,
      lsOptions: lsOpts
    });
    const fallbackAccountOrBypass = mode === "authorized_family" && activeAccountBlindId && !pendingSwitch ? activeAccountBlindId : "local_bypass";
    const home = this.opts.userHomeDir ?? os5.homedir();
    const conversationsDbDir = path10.join(home, ".gemini", "antigravity", "conversations");
    let activeLocalContextTokens = prevSnapshot.activeLocalContextTokens;
    let activeLocalCacheHitRatio = prevSnapshot.activeLocalCacheHitRatio;
    if (opts?.transcriptPath && fs11.existsSync(opts.transcriptPath)) {
      const sid = opts.conversationId;
      const singleRes = await scanTranscriptIncremental({
        stateDb,
        transcriptPath: opts.transcriptPath,
        sessionId: sid,
        rootByConversationId: swarmTopo.rootByConversationId,
        sessionSqliteDbPath: sid ? path10.join(conversationsDbDir, `${sid}.db`) : null,
        fallbackAccountOrBypass,
        familyId: config.familyId,
        privacyMode: config.privacyMode,
        devicePseudonymKey: cryptoMat.devicePseudonymKey,
        kE2ee: cryptoMat.kE2ee,
        windowResetByBucketId,
        activeBucketIds,
        priceCatalog: effectiveCatalog.entries,
        nowMs
      });
      if (singleRes.activeContextTokens > 0) {
        activeLocalContextTokens = singleRes.activeContextTokens;
        activeLocalCacheHitRatio = singleRes.activeCacheHitRatio;
      }
    } else {
      const brainRoots = [
        path10.join(home, ".gemini", "antigravity", "brain"),
        path10.join(home, ".gemini", "antigravity-cli", "brain"),
        path10.join(home, ".gemini", "antigravity-ide", "brain")
      ];
      const dirRes = await scanBrainDirectoryIncremental({
        stateDb,
        brainRootDirs: brainRoots,
        conversationsDbDir,
        rootByConversationId: swarmTopo.rootByConversationId,
        fallbackAccountOrBypass,
        familyId: config.familyId,
        privacyMode: config.privacyMode,
        devicePseudonymKey: cryptoMat.devicePseudonymKey,
        kE2ee: cryptoMat.kE2ee,
        windowResetByBucketId,
        activeBucketIds,
        priceCatalog: effectiveCatalog.entries,
        nowMs
      });
      if (dirRes.latestContextTokens > 0) {
        activeLocalContextTokens = dirRes.latestContextTokens;
        activeLocalCacheHitRatio = dirRes.latestCacheHitRatio;
      }
    }
    const calibrationSamples = [];
    const burnRateByBucket = {};
    let spikeAlert = null;
    const sampledAtMinuteMs = Math.floor(nowMs / 6e4) * 6e4;
    if (!pendingSwitch && buckets.length > 0) {
      for (const b of buckets) {
        if (isFlowBucket(b.bucketId))
          continue;
        stateDb.recordQuotaSamplePoint({
          bucketId: b.bucketId,
          sampledAtMs: nowMs,
          remainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs
        });
        const recentSamples = stateDb.queryRecentQuotaSamples(b.bucketId, nowMs - 60 * 6e4, 120);
        burnRateByBucket[b.bucketId] = computeBucketBurnRateEwma({
          bucketId: b.bucketId,
          samples: recentSamples,
          currentRemainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs,
          nowMs
        });
        const detectedSpike = detectShortWindowSpike({
          bucketId: b.bucketId,
          samples: recentSamples,
          nowMs
        });
        if (detectedSpike && (!spikeAlert || detectedSpike.deltaPpm > spikeAlert.deltaPpm)) {
          spikeAlert = detectedSpike;
        }
        const prevCp = stateDb.getQuotaCheckpoint(b.bucketId);
        const cumTotals = stateDb.queryBucketLocalCumulativeTotals(b.bucketId, activeAccountBlindId ?? void 0);
        if (prevCp && b.resetAtMs !== null && mode === "authorized_family") {
          const segSteps = Math.max(0, cumTotals.stepsCount - prevCp.cumulativeSteps);
          const segCost = Math.max(0, cumTotals.costMicroUsd - prevCp.cumulativeCostMicroUsd);
          const seg = analyzeQuotaCheckpointSegment({
            prevRemainingPpm: prevCp.remainingPpm,
            prevResetAtMs: prevCp.resetAtMs,
            currRemainingPpm: b.remainingPpm,
            currResetAtMs: b.resetAtMs,
            localSegmentStepsCount: segSteps,
            localSegmentCostMicroUsd: segCost
          });
          if (seg.eligibleForLocalCalibration && !seg.hasRemoteGap && seg.deltaPpm > 0) {
            calibrationSamples.push({
              bucketId: b.bucketId,
              windowResetAtMs: b.resetAtMs,
              deltaRemainingPpm: seg.deltaPpm,
              deltaCostMicroUsd: segCost,
              sampledAtMinuteMs
            });
          }
        }
        stateDb.upsertQuotaCheckpoint({
          bucketId: b.bucketId,
          remainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs,
          sampledAtMs: nowMs,
          cumulativeSteps: cumTotals.stepsCount,
          cumulativeCostMicroUsd: cumTotals.costMicroUsd
        });
      }
    }
    const { bindingBucketId, geminiFallbackHint } = computeBindingBucketAndFallbackHint(buckets, nowMs);
    const swarmTreeRollups = stateDb.querySwarmTreeRollups(8);
    let myBucketBudgets = prevSnapshot.myBucketBudgets;
    let peerActiveLeases = prevSnapshot.peerActiveLeases;
    let reconciliation = prevSnapshot.reconciliation ?? [];
    let pendingGrants = prevSnapshot.pendingGrants ?? [];
    let slotQueue = prevSnapshot.slotQueue ?? [];
    let unreadChatCount = prevSnapshot.unreadChatCount ?? 0;
    let syncHealth = prevSnapshot.syncHealth ?? {
      lastSuccessAtMs: null,
      lastAttemptAtMs: null,
      lastErrorCode: null,
      pendingQueueCount: 0,
      consecutiveFailures: 0,
      clockOffsetMs: config.clockOffsetMs,
      proxyActive: Boolean(config.proxyUrl)
    };
    try {
      const localTel = collectLocalSessionTelemetry({
        conversationId: opts?.conversationId ?? null,
        userHomeDir: this.opts.userHomeDir,
        nowMs
      });
      if (localTel) {
        saveLocalSessionTelemetry(this.pluginDataDir, localTel);
      }
    } catch {
    }
    if (cryptoMat.syncCtx && (mode === "authorized_family" || mode === "restricted_family") && activeAccountBlindId && !pendingSwitch) {
      try {
        let ownerSealedModelBlobs = [];
        if (mode === "authorized_family" && !config.reportingPaused && config.adminPublicKeySpkiB64 && config.familyId) {
          try {
            ownerSealedModelBlobs = await this.buildOwnerSealedModelBlobs({
              stateDb,
              familyId: config.familyId,
              accountBlindId: activeAccountBlindId,
              adminPublicKeySpkiB64: config.adminPublicKeySpkiB64,
              nowMs
            });
          } catch {
            ownerSealedModelBlobs = [];
          }
        }
        const promptCreditsPayload = credits && (credits.availablePromptCredits !== null || credits.monthlyPromptCredits !== null) ? {
          available: credits.availablePromptCredits,
          monthly: credits.monthlyPromptCredits,
          ...promptCreditsUnexpectedDrop ? { unexpectedDrop: true } : {}
        } : void 0;
        const wireLeaseAction = normalizeRuntimeLeaseAction(opts?.leaseAction, buckets);
        const pulseOut = await sendStatelessSyncPulse({
          ctx: cryptoMat.syncCtx,
          mode,
          activeAccountBlindId,
          knownPolicyRevision: this.knownPolicyRevision,
          buckets,
          leaseAction: wireLeaseAction,
          ownerSealedModelBlobs,
          promptCredits: promptCreditsPayload,
          calibrationSamples: calibrationSamples.length > 0 ? calibrationSamples : void 0,
          knownPriceCatalogVersion: Math.max(config.knownPriceCatalogVersion, effectiveCatalog.version),
          reportingPaused: config.reportingPaused,
          stateDb,
          dryRun: opts?.dryRunSync,
          nowMs
        });
        config = this.loadOrCreateConfig();
        if (pulseOut.response) {
          syncHealth = {
            lastSuccessAtMs: nowMs,
            lastAttemptAtMs: nowMs,
            lastErrorCode: null,
            pendingQueueCount: stateDb.countPendingOutboundEvents(activeAccountBlindId),
            consecutiveFailures: 0,
            clockOffsetMs: config.clockOffsetMs,
            proxyActive: Boolean(pulseOut.proxyUsed || config.proxyUrl)
          };
          if (!pulseOut.response.accountMatched) {
            mode = "personal_bypass";
            myBucketBudgets = [];
            peerActiveLeases = [];
            reconciliation = [];
            pendingGrants = [];
            slotQueue = [];
            unreadChatCount = 0;
            this.stopRealtimeWs();
            stateDb.recordAccountTimelineTransition("local_bypass", nowMs);
            const nextPersonal = Array.from(/* @__PURE__ */ new Set([
              ...config.personalAccountBlindIds,
              activeAccountBlindId.toLowerCase()
            ])).slice(0, 32);
            config = { ...config, personalAccountBlindIds: nextPersonal };
            this.saveConfig(config);
          } else {
            this.knownPolicyRevision = pulseOut.response.policyRevision;
            mode = pulseOut.response.accessPolicy === "restricted" ? "restricted_family" : "authorized_family";
            myBucketBudgets = pulseOut.response.myBucketBudgets;
            peerActiveLeases = pulseOut.response.peerActiveLeases;
            if (Array.isArray(pulseOut.response.reconciliation)) {
              reconciliation = pulseOut.response.reconciliation;
            }
            if (Array.isArray(pulseOut.response.pendingGrants)) {
              pendingGrants = pulseOut.response.pendingGrants;
            }
            if (Array.isArray(pulseOut.response.slotQueue)) {
              slotQueue = pulseOut.response.slotQueue;
            }
            if (typeof pulseOut.response.unreadChatCount === "number") {
              unreadChatCount = pulseOut.response.unreadChatCount;
            }
            let configChanged = false;
            const normalizedBlind = activeAccountBlindId.toLowerCase();
            if (!config.knownFamilyAccountBlindIds.includes(normalizedBlind)) {
              config = {
                ...config,
                knownFamilyAccountBlindIds: [
                  ...config.knownFamilyAccountBlindIds,
                  normalizedBlind
                ].slice(0, 16)
              };
              configChanged = true;
            }
            if (pulseOut.response.policyRevision !== config.knownPolicyRevision) {
              config = {
                ...config,
                knownPolicyRevision: pulseOut.response.policyRevision
              };
              configChanged = true;
            }
            if (pulseOut.response.adminPublicKeySpkiB64 && pulseOut.response.adminPublicKeySpkiB64 !== config.adminPublicKeySpkiB64) {
              config = {
                ...config,
                adminPublicKeySpkiB64: pulseOut.response.adminPublicKeySpkiB64
              };
              configChanged = true;
            }
            if (Array.isArray(pulseOut.response.priceCatalog) && pulseOut.response.priceCatalog.length > 0 && typeof pulseOut.response.priceCatalogVersion === "number" && pulseOut.response.priceCatalogVersion > config.knownPriceCatalogVersion) {
              const converted = convertWirePriceCatalogItems(pulseOut.response.priceCatalog);
              saveDynamicPriceCatalog(this.pluginDataDir, {
                version: pulseOut.response.priceCatalogVersion,
                updatedAtMs: nowMs,
                entries: converted
              });
              config = {
                ...config,
                knownPriceCatalogVersion: pulseOut.response.priceCatalogVersion
              };
              configChanged = true;
              try {
                const mergedCatalog = mergePriceCatalog(converted, DEFAULT_PRICE_CATALOG);
                await stateDb.repriceProvisionalRecords({
                  priceCatalog: mergedCatalog,
                  familyId: config.familyId,
                  privacyMode: config.privacyMode,
                  devicePseudonymKey: cryptoMat.devicePseudonymKey,
                  kE2ee: cryptoMat.kE2ee
                });
              } catch {
              }
            }
            if (configChanged) {
              this.saveConfig(config);
            }
          }
        }
      } catch (err) {
        const errCode = err instanceof SyncHttpError ? err.errorCode : err instanceof Error ? err.name || "network_error" : "network_error";
        syncHealth = {
          lastSuccessAtMs: syncHealth.lastSuccessAtMs,
          lastAttemptAtMs: nowMs,
          lastErrorCode: errCode.slice(0, 128),
          pendingQueueCount: stateDb.countPendingOutboundEvents(activeAccountBlindId),
          consecutiveFailures: (syncHealth.consecutiveFailures ?? 0) + 1,
          clockOffsetMs: this.loadOrCreateConfig().clockOffsetMs,
          proxyActive: Boolean(config.proxyUrl)
        };
      }
    } else if (mode === "personal_bypass" || mode === "local_only") {
      myBucketBudgets = [];
      peerActiveLeases = [];
      reconciliation = [];
      pendingGrants = [];
      slotQueue = [];
      unreadChatCount = 0;
      this.stopRealtimeWs();
    }
    if (localProfileEmail && !pendingSwitch) {
      try {
        upsertLocalAccountProfile(this.accountProfilesPath, {
          email: localProfileEmail,
          displayName: localProfileDisplayName,
          planTier: credits?.userTierName ?? credits?.userTierId ?? "",
          isFamilyAccount: mode === "authorized_family" || mode === "restricted_family",
          mode,
          needsRelogin: false,
          buckets: buckets.map((b) => ({
            bucketId: b.bucketId,
            window: b.window,
            remainingPpm: b.remainingPpm,
            resetAtMs: b.resetAtMs
          }))
        }, nowMs);
      } catch {
      }
    }
    const updatedSnapshot = {
      schemaVersion: 2,
      locale: config.locale,
      updatedAtMs: nowMs,
      quotaUpdatedAtMs: nowMs,
      grantsUpdatedAtMs: prevSnapshot.grantsUpdatedAtMs ?? null,
      lsVersion,
      mode,
      activeAccountBlindId: mode === "personal_bypass" ? null : activeAccountBlindId,
      confirmedAccountFingerprint: confirmedFingerprint,
      pendingSwitch,
      storageUnverified,
      reportingPaused: config.reportingPaused,
      inFlightReservedPpm: opts?.inFlightReservedPpm ?? prevSnapshot.inFlightReservedPpm ?? 0,
      promptCreditsUnexpectedDrop,
      previousAvailablePromptCredits: currCreditsAvailable,
      zeroCreditBurnEnabled: config.zeroCreditBurnEnabled,
      economyAutopilotEnabled: false,
      economyAutoActivateBelowPpm: config.economyAutoActivateBelowPpm,
      economyTargetModel: config.economyTargetModel,
      swarmPreflightMinRemainingPpm: config.swarmPreflightMinRemainingPpm,
      softWarn80Ppm: config.softWarn80Ppm,
      sprintWarn95Ppm: config.sprintWarn95Ppm,
      hardBlock100Ppm: config.hardBlock100Ppm,
      runawayLoopHardCapPpm: config.runawayLoopHardCapPpm,
      ...config.quietHours ? { quietHours: config.quietHours } : {},
      composerHudEnabled: config.composerHudEnabled,
      composerLocalStatsEnabled: config.composerLocalStatsEnabled,
      composerCoexistCompact: config.composerCoexistCompact,
      sidebarAccountSwitcherEnabled: config.sidebarAccountSwitcherEnabled,
      votePopupEnabled: config.votePopupEnabled,
      credits,
      buckets,
      myBucketBudgets,
      peerActiveLeases,
      reconciliation,
      pendingGrants,
      slotQueue,
      unreadChatCount,
      ...activeLocalContextTokens !== void 0 ? { activeLocalContextTokens } : {},
      ...activeLocalCacheHitRatio !== void 0 ? { activeLocalCacheHitRatio } : {},
      syncHealth,
      lsSchemaHealth: getGlobalLsSchemaHealth(),
      ...Object.keys(burnRateByBucket).length > 0 ? { burnRateByBucket } : {},
      bindingBucketId,
      geminiFallbackHint,
      spikeAlert,
      swarmTreeRollups,
      configWarning: config.lastConfigSalvageWarning ?? null
    };
    const saved = this.saveSnapshot(updatedSnapshot);
    if (this.opts.enableRealtimeWs && mode === "authorized_family" && !pendingSwitch && !opts?.dryRunSync) {
      void this.startRealtimeWs().catch(() => {
      });
    }
    return saved;
  }
  async updateLocalPolicy(patch) {
    const config = this.loadOrCreateConfig();
    const nextEconomyEnabled = patch.economyAutopilotEnabled ?? patch.autoDowngradeSwarmModel ?? config.economyAutopilotEnabled;
    const nextEconomyModel = patch.economyTargetModel ?? patch.fallbackModel ?? config.economyTargetModel;
    const nextSwarmMinPpm = patch.swarmPreflightMinRemainingPpm ?? (patch.longTaskGuardEnabled === false ? 0 : patch.longTaskGuardEnabled === true && config.swarmPreflightMinRemainingPpm === 0 ? 2e5 : config.swarmPreflightMinRemainingPpm);
    const nextTier3 = patch.experimentalLocalColdVaultSwap ?? patch.switchTier3ExperimentalEnabled ?? config.experimentalLocalColdVaultSwap;
    const nextLocale = patch.locale !== void 0 ? UiLocaleSchema.parse(patch.locale) : config.locale;
    const updatedConfig = LocalConfigSchema.parse({
      ...config,
      locale: nextLocale,
      zeroCreditBurnEnabled: patch.zeroCreditBurnEnabled ?? config.zeroCreditBurnEnabled,
      // v2.0 permanently disables automatic model downgrade
      economyAutopilotEnabled: false,
      economyTargetModel: nextEconomyModel,
      economyAutoActivateBelowPpm: patch.economyAutoActivateBelowPpm ?? config.economyAutoActivateBelowPpm,
      swarmPreflightMinRemainingPpm: nextSwarmMinPpm,
      composerHudEnabled: patch.composerHudEnabled ?? config.composerHudEnabled,
      composerLocalStatsEnabled: patch.composerLocalStatsEnabled ?? config.composerLocalStatsEnabled,
      composerCoexistCompact: patch.composerCoexistCompact ?? config.composerCoexistCompact,
      sidebarAccountSwitcherEnabled: patch.sidebarAccountSwitcherEnabled ?? config.sidebarAccountSwitcherEnabled,
      votePopupEnabled: patch.votePopupEnabled ?? config.votePopupEnabled,
      experimentalLocalColdVaultSwap: nextTier3,
      personalAccountBlindIds: patch.personalAccountBlindIds ?? config.personalAccountBlindIds,
      knownFamilyAccountBlindIds: patch.knownFamilyAccountBlindIds ?? config.knownFamilyAccountBlindIds,
      proxyUrl: patch.proxyUrl !== void 0 ? patch.proxyUrl : config.proxyUrl,
      reportingPaused: patch.reportingPaused ?? config.reportingPaused,
      cnyRate: patch.cnyRate ?? config.cnyRate,
      ...patch.quietHours !== void 0 ? { quietHours: patch.quietHours } : config.quietHours ? { quietHours: config.quietHours } : {},
      swarmTreeCostCapMicroUsd: patch.swarmTreeCostCapMicroUsd !== void 0 ? patch.swarmTreeCostCapMicroUsd : config.swarmTreeCostCapMicroUsd,
      privacyBlurEnabled: patch.privacyBlurEnabled ?? config.privacyBlurEnabled,
      softWarn80Ppm: patch.softWarn80Ppm ?? config.softWarn80Ppm,
      sprintWarn95Ppm: patch.sprintWarn95Ppm ?? config.sprintWarn95Ppm,
      hardBlock100Ppm: patch.hardBlock100Ppm ?? config.hardBlock100Ppm,
      runawayLoopHardCapPpm: patch.runawayLoopHardCapPpm ?? config.runawayLoopHardCapPpm
    });
    this.saveConfig(updatedConfig);
    const snap = await this.getSnapshot();
    return this.saveSnapshot({
      ...snap,
      locale: updatedConfig.locale,
      updatedAtMs: Date.now(),
      reportingPaused: updatedConfig.reportingPaused,
      ...updatedConfig.quietHours ? { quietHours: updatedConfig.quietHours } : {},
      zeroCreditBurnEnabled: updatedConfig.zeroCreditBurnEnabled,
      economyAutopilotEnabled: false,
      economyTargetModel: updatedConfig.economyTargetModel,
      economyAutoActivateBelowPpm: updatedConfig.economyAutoActivateBelowPpm,
      swarmPreflightMinRemainingPpm: updatedConfig.swarmPreflightMinRemainingPpm,
      composerHudEnabled: updatedConfig.composerHudEnabled,
      composerLocalStatsEnabled: updatedConfig.composerLocalStatsEnabled,
      composerCoexistCompact: updatedConfig.composerCoexistCompact,
      sidebarAccountSwitcherEnabled: updatedConfig.sidebarAccountSwitcherEnabled,
      votePopupEnabled: updatedConfig.votePopupEnabled,
      softWarn80Ppm: updatedConfig.softWarn80Ppm,
      sprintWarn95Ppm: updatedConfig.sprintWarn95Ppm,
      hardBlock100Ppm: updatedConfig.hardBlock100Ppm,
      runawayLoopHardCapPpm: updatedConfig.runawayLoopHardCapPpm
    });
  }
  async enrollFamilyHub(input) {
    const config = this.loadOrCreateConfig();
    const familyId = input.familyId.trim().toLowerCase();
    const endpointUrl = input.endpointUrl.trim().replace(/\/+$/, "");
    const derived = await deriveFamilyKeys(input.familyPasskey, familyId);
    const kp = await generateDeviceEd25519KeyPair();
    try {
      const enrollRes = await enrollDeviceWithFamilyHub({
        hubApiBaseUrl: endpointUrl,
        familyId,
        deviceId: config.deviceId,
        enrollmentCode: input.enrollmentCode,
        publicKeySpkiB64: kp.publicKeySpkiB64,
        deviceLabel: input.deviceLabel,
        kE2ee: derived.kE2ee,
        dryRun: input.dryRun,
        auditFilePath: this.auditFilePath,
        allowLocalhostHttp: this.opts.allowLocalhostHttp,
        fetchImpl: this.opts.fetchImpl,
        proxyUrl: config.proxyUrl
      });
      if (input.dryRun || !enrollRes.enrolled) {
        return { deviceId: config.deviceId, enrolled: false };
      }
      this.vault.saveFamilyVault(familyId, {
        kMasterRaw: derived.kMasterRaw,
        ed25519PrivateKeyPkcs8: kp.privateKeyPkcs8Bytes,
        createdAtMs: Date.now()
      });
      this.invalidateCryptoCache();
      this.saveConfig({
        ...config,
        familyId,
        hubApiBaseUrl: endpointUrl,
        dashboardBaseUrl: input.dashboardUrl?.trim() ?? config.dashboardBaseUrl,
        lastConfigSalvageWarning: null
      });
      await this.refreshNow();
      return { deviceId: config.deviceId, enrolled: true };
    } finally {
      derived.zeroizeMasterKey();
      kp.zeroizePrivateKey();
    }
  }
  async checkSwitchSafety(opts) {
    const config = this.loadOrCreateConfig();
    const lsOpts = this.getLsOptions();
    if (opts?.refreshHubLeases) {
      await this.refreshNow().catch(() => {
      });
    }
    const conn = await discoverLocalLanguageServer(lsOpts);
    const snap = await this.getSnapshot();
    const locale = opts?.locale ?? snap.locale ?? config.locale ?? "zh-CN";
    return checkWindowsAccountSwitchSafety({
      conn,
      lsOptions: lsOpts,
      peerActiveLeases: snap.peerActiveLeases,
      targetMode: opts?.targetMode ?? "family",
      storageUnverified: snap.storageUnverified ?? false,
      needConcurrentDualOpen: opts?.needConcurrentDualOpen,
      locale
    });
  }
  async requestQuotaOverride(input) {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const isEn = (input.locale ?? snap.locale ?? config.locale ?? "zh-CN") === "en";
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || snap.mode === "local_only" || snap.mode === "personal_bypass") {
      return {
        requested: false,
        message: isEn ? "Currently in Air-Gapped Local Mode or Personal Non-Family Bypass; no family pool override is needed." : "\u5F53\u524D\u5904\u4E8E\u7EAF\u672C\u5730\u79BB\u7EBF\u6A21\u5F0F\u6216\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u53F7\u76F4\u901A\u6001\uFF0C\u65E0\u9700\u7533\u8BF7\u5BB6\u5EAD\u6C60\u63D0\u989D\u3002"
      };
    }
    const targetBucket = snap.buckets.find((b) => b.bucketId === input.bucketId);
    const targetBudget = snap.myBucketBudgets.find((b) => b.bucketId === input.bucketId);
    const windowResetAtMs = targetBudget?.windowResetAtMs ?? targetBucket?.resetAtMs ?? Date.now() + 5 * 36e5;
    const grantId = randomUUID2();
    const res = await sendQuotaOverrideRequest({
      ctx: cryptoMat.syncCtx,
      grantId,
      accountBlindId: snap.activeAccountBlindId,
      bucketId: input.bucketId,
      windowResetAtMs,
      requestedExtraPpm: input.extraPpm,
      reason: input.reason,
      dryRun: input.dryRun
    });
    return {
      requested: res.requested,
      grantId: res.grantId,
      message: res.requested ? isEn ? "Submitted E2EE temporary quota override request. Once >50% of authorized family members approve, limits unlock immediately." : "\u5DF2\u901A\u8FC7 E2EE \u52A0\u5BC6\u63D0\u4EA4\u672C\u5468\u671F\u4E34\u65F6\u63D0\u989D\u7533\u8BF7\uFF0C\u8D85\u8FC7\u534A\u6570\u6709\u6743\u9650\u7684\u5BB6\u5EAD\u6210\u5458\u540C\u610F\u540E\u5C06\u7ACB\u5373\u5F00\u653E\u9650\u989D\u3002" : isEn ? "Generated Dry-Run override packet preview (0 bytes sent over network)." : "\u5DF2\u751F\u6210 Dry-Run \u63D0\u989D\u62A5\u6587\u9884\u89C8\uFF08\u672A\u53D1\u9001\u81F3\u7F51\u7EDC\uFF09\u3002"
    };
  }
  getLocalSessionTelemetry(conversationId) {
    const fresh = collectLocalSessionTelemetry({
      conversationId: conversationId ?? null,
      userHomeDir: this.opts.userHomeDir
    });
    if (fresh) {
      saveLocalSessionTelemetry(this.pluginDataDir, fresh);
      return fresh;
    }
    return readLocalSessionTelemetry(this.pluginDataDir);
  }
  getSwarmTreeRollups(limit = 20) {
    return this.getStateDb().querySwarmTreeRollups(limit);
  }
  async setReportingPaused(paused) {
    return this.updateLocalPolicy({ reportingPaused: paused });
  }
  async listGrantsDecrypted() {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || snap.mode !== "authorized_family" || !config.familyId) {
      return [];
    }
    const grants = await fetchAgentGrants({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId
    });
    const out = [];
    for (const g of grants) {
      let reasonText = null;
      if (g.e2eeReasonBlob && cryptoMat.kE2ee) {
        try {
          const dec = await decryptE2eeBlob(cryptoMat.kE2ee, g.e2eeReasonBlob, {
            familyId: config.familyId,
            recordType: "grant_note",
            grantId: g.grantId,
            accountBlindId: g.accountBlindId,
            windowResetAtMs: g.windowResetAtMs
          });
          reasonText = typeof dec.reason === "string" ? dec.reason : null;
        } catch {
          reasonText = null;
        }
      }
      out.push({ ...g, reasonText, decryptedReason: reasonText });
    }
    this.saveSnapshot({
      ...snap,
      pendingGrants: grants,
      grantsUpdatedAtMs: Date.now()
    });
    return out;
  }
  async voteOnGrant(inputOrGrantId, positionalVote) {
    const input = typeof inputOrGrantId === "string" ? { grantId: inputOrGrantId, vote: positionalVote } : inputOrGrantId;
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || snap.mode !== "authorized_family") {
      throw new Error("Only enrolled authorized family members can vote on quota overrides");
    }
    const res = await sendAgentGrantVote({
      ctx: cryptoMat.syncCtx,
      grantId: input.grantId,
      voterAccountBlindId: snap.activeAccountBlindId,
      vote: input.vote
    });
    await this.refreshNow().catch(() => {
    });
    return res;
  }
  async withdrawGrant(grantId) {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || snap.mode !== "authorized_family") {
      throw new Error("Only enrolled authorized family members can withdraw a grant");
    }
    const res = await sendAgentGrantWithdraw({
      ctx: cryptoMat.syncCtx,
      grantId
    });
    await this.listGrantsDecrypted().catch(() => {
    });
    return res;
  }
  async getSlotQueue() {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || snap.mode !== "authorized_family") {
      return { slotQueue: [], serverTimeMs: Date.now() };
    }
    const res = await fetchAgentSlotQueue({ ctx: cryptoMat.syncCtx });
    this.saveSnapshot({ ...snap, slotQueue: res.slotQueue });
    return res;
  }
  async slotQueueAction(input) {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || snap.mode !== "authorized_family") {
      throw new Error("Only enrolled authorized family members can use the slot queue");
    }
    const res = await sendAgentSlotQueueAction({
      ctx: cryptoMat.syncCtx,
      ...input
    });
    this.saveSnapshot({ ...snap, slotQueue: res.slotQueue });
    return res;
  }
  async listChatRoomsDecrypted() {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId || !config.familyId) {
      return { rooms: [], familyMembers: [] };
    }
    const raw = await fetchAgentChatRooms({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId
    });
    const rooms = [];
    for (const r of raw.rooms) {
      let roomName = r.isDefaultFamilyRoom ? "\u5BB6\u5EAD\u603B\u7FA4" : `\u7FA4\u804A ${r.roomId.slice(0, 6)}`;
      if (cryptoMat.kE2ee && r.e2eeRoomNameBlob) {
        try {
          const dec = await decryptE2eeBlob(cryptoMat.kE2ee, r.e2eeRoomNameBlob, {
            familyId: config.familyId,
            recordType: "chat_room_name",
            roomId: r.roomId,
            keyVersion: r.keyVersion
          });
          if (dec.name)
            roomName = dec.name;
        } catch {
        }
      }
      rooms.push({ ...r, roomName });
    }
    const familyMembers = [];
    for (const m of raw.familyMembers) {
      let nickname = `\u6210\u5458 ${m.accountBlindId.slice(0, 6)}`;
      if (cryptoMat.kE2ee && m.e2eeProfileBlob) {
        try {
          const dec = await decryptE2eeBlob(cryptoMat.kE2ee, m.e2eeProfileBlob, {
            familyId: config.familyId,
            recordType: "member_profile",
            accountBlindId: m.accountBlindId
          });
          if (dec.nickname)
            nickname = dec.nickname;
        } catch {
        }
      }
      familyMembers.push({
        accountBlindId: m.accountBlindId,
        accessPolicy: m.accessPolicy,
        nickname
      });
    }
    return { rooms, familyMembers };
  }
  async createChatRoomEncrypted(input) {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !cryptoMat.kE2ee || !snap.activeAccountBlindId || !config.familyId) {
      throw new Error("Family hub enrollment required to create group chat");
    }
    const members = Array.from(/* @__PURE__ */ new Set([snap.activeAccountBlindId, ...input.memberAccountBlindIds]));
    if (members.length > 6) {
      throw new Error("Group chat supports at most 6 family members");
    }
    const roomId = randomUUID2();
    const e2eeRoomNameBlob = await encryptE2eeBlob(cryptoMat.kE2ee, { name: input.roomName.trim().slice(0, 48) || "\u5BB6\u5EAD\u7FA4\u804A" }, {
      familyId: config.familyId,
      recordType: "chat_room_name",
      roomId,
      keyVersion: 1
    });
    return createAgentChatRoom({
      ctx: cryptoMat.syncCtx,
      roomId,
      creatorAccountBlindId: snap.activeAccountBlindId,
      e2eeRoomNameBlob,
      memberAccountBlindIds: members
    });
  }
  async listChatMessagesDecrypted(roomId, keyVersion = 1, limit = 50, opts) {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !cryptoMat.kChatBase || !snap.activeAccountBlindId || !config.familyId) {
      return [];
    }
    const raw = await fetchAgentChatMessages({
      ctx: cryptoMat.syncCtx,
      roomId,
      accountBlindId: snap.activeAccountBlindId,
      limit
    });
    const roomKey = opts?.roomKey ?? await deriveChatRoomKey(cryptoMat.kChatBase, roomId, keyVersion);
    const out = [];
    for (const m of raw) {
      let text = "[\u5DF2\u52A0\u5BC6\u6D88\u606F]";
      try {
        const dec = await decryptE2eeBlob(roomKey, m.e2eeBodyBlob, {
          familyId: config.familyId,
          recordType: "chat_msg",
          roomId: m.roomId,
          msgId: m.msgId,
          sentAtMs: m.sentAtMs
        });
        if (typeof dec.text === "string")
          text = dec.text;
      } catch {
      }
      out.push({ ...m, text });
    }
    return out;
  }
  async sendChatMessageEncrypted(input) {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !cryptoMat.kChatBase || !snap.activeAccountBlindId || !config.familyId) {
      throw new Error("Family hub enrollment required to send chat message");
    }
    const cleanText = input.text.trim();
    if (!cleanText) {
      throw new Error("Message text cannot be empty");
    }
    if (cleanText.length > MAX_CHAT_PLAINTEXT_CHARS) {
      throw new RangeError(`Chat message exceeds maximum length of ${MAX_CHAT_PLAINTEXT_CHARS} characters (got ${cleanText.length})`);
    }
    const msgId = randomUUID2();
    const sentAtMs = Date.now();
    const roomKey = input.roomKey ?? await deriveChatRoomKey(cryptoMat.kChatBase, input.roomId, input.keyVersion ?? 1);
    const e2eeBodyBlob = await encryptE2eeBlob(roomKey, { text: cleanText }, {
      familyId: config.familyId,
      recordType: "chat_msg",
      roomId: input.roomId,
      msgId
    });
    return sendAgentChatMessage({
      ctx: cryptoMat.syncCtx,
      roomId: input.roomId,
      msgId,
      senderAccountBlindId: snap.activeAccountBlindId,
      msgKind: input.msgKind ?? "text",
      e2eeBodyBlob,
      sentAtMs
    });
  }
  async issueWebHandoffLink() {
    const config = this.loadOrCreateConfig();
    const snap = await this.getSnapshot();
    const cryptoMat = await this.loadCryptoMaterial(config);
    if (!cryptoMat.syncCtx || !snap.activeAccountBlindId) {
      throw new Error("Family hub enrollment required");
    }
    const issued = await issueAgentWebHandoff({
      ctx: cryptoMat.syncCtx,
      accountBlindId: snap.activeAccountBlindId
    });
    const base = (config.dashboardBaseUrl || config.hubApiBaseUrl?.replace("://agy-api.", "://agy.") || "https://agy.example.com").replace(/\/+$/, "");
    const url = `${base}/#handoff=${encodeURIComponent(issued.handoffToken)}&family=${encodeURIComponent(config.familyId ?? "")}`;
    return {
      url,
      dashboardUrl: url,
      handoffToken: issued.handoffToken,
      expiresAtMs: issued.expiresAtMs
    };
  }
  async readOutboundAuditLog(limit = 50) {
    const entries = readRecentOutboundAuditEntries({
      auditFilePath: this.auditFilePath,
      limit
    });
    const backupPath = `${this.auditFilePath.replace(/\.jsonl$/i, "")}.1.jsonl`;
    let totalBytes = 0;
    for (const p of [this.auditFilePath, backupPath]) {
      if (fs11.existsSync(p)) {
        try {
          totalBytes += fs11.statSync(p).size;
        } catch {
        }
      }
    }
    return {
      entries,
      totalBytes,
      auditFilePath: this.auditFilePath
    };
  }
  /**
   * Right-to-Erasure & Leave Family (`B-19`):
   * Keeps local Vault & signing key intact when `remoteErased === false` (so user can retry remote erase when back online),
   * unless `opts?.forceLocalOnly === true` or the device was never remotely enrolled.
   */
  async selfEraseAndLeaveFamily(opts) {
    const config = this.loadOrCreateConfig();
    const cryptoMat = await this.loadCryptoMaterial(config);
    this.stopRealtimeWs();
    const hadRemoteHub = Boolean(cryptoMat.syncCtx);
    let remoteErased = false;
    if (cryptoMat.syncCtx) {
      try {
        const res = await sendSignedSelfErase({ ctx: cryptoMat.syncCtx });
        remoteErased = res.remoteErased;
      } catch {
        remoteErased = false;
      }
    }
    if (hadRemoteHub && !remoteErased && opts?.forceLocalOnly !== true) {
      return {
        remoteErased: false,
        localVaultCleared: false,
        retainedLocalVaultForRetry: true
      };
    }
    let localVaultCleared = false;
    if (config.familyId) {
      localVaultCleared = this.vault.deleteFamilyVault(config.familyId);
    }
    this.invalidateCryptoCache();
    const freshConfig = LocalConfigSchema.parse({
      ...config,
      deviceId: randomUUID2(),
      familyId: null,
      hubApiBaseUrl: null,
      dashboardBaseUrl: null,
      knownFamilyAccountBlindIds: [],
      knownPolicyRevision: 0,
      knownPriceCatalogVersion: 0,
      adminPublicKeySpkiB64: null
    });
    this.saveConfig(freshConfig);
    const stateDb = this.getStateDb();
    stateDb.db.exec("DELETE FROM outbound_events_queue;");
    this.saveSnapshot(createInitialQuotaSnapshot(freshConfig));
    return {
      remoteErased,
      localVaultCleared,
      retainedLocalVaultForRetry: false
    };
  }
};
async function runDetachedSync(opts) {
  const runtime = new FamilyControlRuntime({
    pluginDataDir: opts.pluginDataDir,
    localAppDataDir: opts.localAppDataDir,
    userHomeDir: opts.userHomeDir,
    appDataDir: opts.appDataDir,
    vaultProvider: opts.vaultProvider,
    fetchImpl: opts.fetchImpl,
    allowLocalhostHttp: opts.allowLocalhostHttp,
    enableRealtimeWs: false
  });
  try {
    return await runtime.refreshNow({
      transcriptPath: opts.transcriptPath,
      conversationId: opts.conversationId,
      leaseAction: opts.leaseAction ?? { op: "none" },
      inFlightReservedPpm: opts.inFlightReservedPpm
    });
  } finally {
    runtime.close();
  }
}

// ../core/dist/safety-logs.js
import { createHash as createHash3 } from "node:crypto";
import fs12 from "node:fs";
import os6 from "node:os";
import path11 from "node:path";
var DEFAULT_MAX_BYTES_PER_FILE = 2 * 1024 * 1024;

// ../core/dist/join-package.js
var JoinPackagePayloadSchema = external_exports.object({
  v: external_exports.literal(1),
  endpointUrl: external_exports.string().url().max(256),
  familyId: UuidV4Schema,
  enrollmentCode: external_exports.string().min(6).max(64).regex(/^[A-Za-z0-9._-]+$/, "Enrollment code must be URL-safe ASCII"),
  dashboardUrl: external_exports.string().url().max(256).optional()
}).strict();

// ../core/dist/conversation-archive.js
import fs13 from "node:fs";
import os7 from "node:os";
import path12 from "node:path";
var DEFAULT_CONVERSATIONS_WARN_BYTES = 2 * 1024 * 1024 * 1024;

// ../core/dist/error-i18n.js
var ERROR_CODE_DICTIONARY = Object.freeze({
  device_account_mismatch: {
    category: "auth",
    zh: {
      title: "\u5F53\u524D\u767B\u5F55\u8D26\u53F7\u4E0E\u5BB6\u5EAD\u8BBE\u5907\u7ED1\u5B9A\u4E0D\u4E00\u81F4",
      detail: "\u672C\u5730\u68C0\u6D4B\u5230\u7684 Antigravity \u767B\u5F55\u8D26\u53F7\u5C1A\u672A\u5F52\u5C5E\u5230\u8BE5\u5BB6\u5EAD\u7EC4\u3002",
      recoveryHint: "\u5982\u6B63\u5728\u4F7F\u7528\u4E2A\u4EBA\u8D26\u53F7\uFF0C\u5DF2\u81EA\u52A8\u9759\u9ED8\u9694\u79BB\uFF1B\u82E5\u9700\u5207\u56DE\u5BB6\u5EAD\u8D26\u53F7\uFF0C\u8BF7\u5207\u6362\u767B\u5F55\u540E\u7B49\u5F85\u540C\u6B65\u6062\u590D\u3002"
    },
    en: {
      title: "Signed-in account does not match enrolled family device",
      detail: "The active local Antigravity account is not bound to this family group.",
      recoveryHint: "Personal accounts stay isolated automatically; switch back to your family account to resume sync."
    }
  },
  clock_skew: {
    category: "auth",
    zh: {
      title: "\u672C\u673A\u65F6\u95F4\u4E0E\u4E91\u7AEF\u4E2D\u5FC3\u504F\u5DEE\u8FC7\u5927",
      detail: "\u7B7E\u540D\u65F6\u95F4\u6233\u8D85\u51FA\u5141\u8BB8\u7A97\u53E3\uFF0C\u5DF2\u81EA\u52A8\u5C1D\u8BD5\u5BF9\u9F50\u670D\u52A1\u7AEF\u65F6\u949F\u3002",
      recoveryHint: "\u82E5\u6301\u7EED\u62A5\u9519\uFF0C\u8BF7\u68C0\u67E5 Windows \u7CFB\u7EDF\u81EA\u52A8\u540C\u6B65\u65F6\u95F4\u8BBE\u7F6E\u3002"
    },
    en: {
      title: "Local system clock skew exceeds tolerance",
      detail: "Request signature timestamp drifted beyond the allowed window; automatic clock offset calibration has been triggered.",
      recoveryHint: "If this persists, enable automatic time sync in Windows Date & Time settings."
    }
  },
  pin_locked: {
    category: "security",
    zh: {
      title: "\u7BA1\u7406 PIN \u5DF2\u4E34\u65F6\u9501\u5B9A",
      detail: "\u8FDE\u7EED\u9A8C\u8BC1\u5931\u8D25\u6B21\u6570\u8FC7\u591A\uFF0C\u7CFB\u7EDF\u5DF2\u89E6\u53D1\u51B7\u5374\u4FDD\u62A4\u3002",
      recoveryHint: "\u8BF7\u7B49\u5F85\u51B7\u5374\u5012\u8BA1\u65F6\u7ED3\u675F\u540E\u518D\u91CD\u8BD5\uFF0C\u6216\u8054\u7CFB\u5BB6\u5EAD\u7EC4\u7BA1\u7406\u5458\u534F\u52A9\u3002"
    },
    en: {
      title: "Admin PIN temporarily locked",
      detail: "Too many failed PIN verification attempts triggered cooldown protection.",
      recoveryHint: "Wait for the cooldown window to expire before retrying."
    }
  },
  seat_claim_required: {
    category: "auth",
    zh: {
      title: "\u9700\u8981\u786E\u8BA4\u5BB6\u5EAD\u6210\u5458\u5E2D\u4F4D\u7ED1\u5B9A",
      detail: "\u5F53\u524D\u8BBE\u5907\u5DF2\u5165\u7EC4\uFF0C\u4F46\u5C1A\u672A\u4E0E\u5177\u4F53\u6210\u5458\u5E2D\u4F4D\u5B8C\u6210\u914D\u5BF9\u3002",
      recoveryHint: "\u8BF7\u5728\u4EEA\u8868\u76D8\u6216\u5165\u7EC4\u5411\u5BFC\u4E2D\u5B8C\u6210\u5E2D\u4F4D\u8BA4\u9886\u3002"
    },
    en: {
      title: "Family seat claim required",
      detail: "This device is enrolled but not yet paired with a member seat.",
      recoveryHint: "Complete seat claim in the Family Dashboard or enrollment wizard."
    }
  },
  rate_limited: {
    category: "network",
    zh: {
      title: "\u8BF7\u6C42\u9891\u7387\u8FC7\u9AD8\uFF0C\u5DF2\u89E6\u53D1\u9650\u6D41",
      detail: "\u77ED\u65F6\u95F4\u5185\u5411\u4E91\u7AEF\u53D1\u9001\u4E86\u8FC7\u591A\u8BF7\u6C42\u3002",
      recoveryHint: "\u8BF7\u7A0D\u5019\u7247\u523B\u518D\u91CD\u8BD5\uFF0C\u540E\u53F0\u540C\u6B65\u4F1A\u81EA\u52A8\u9000\u907F\u6062\u590D\u3002"
    },
    en: {
      title: "Rate limit exceeded",
      detail: "Too many requests were sent within a short window.",
      recoveryHint: "Wait briefly and retry; background sync backs off automatically."
    }
  },
  enrollment_code_invalid: {
    category: "auth",
    zh: {
      title: "\u5165\u7EC4\u9080\u8BF7\u7801\u65E0\u6548",
      detail: "\u9080\u8BF7\u7801\u53EF\u80FD\u8F93\u5165\u6709\u8BEF\u3001\u5DF2\u88AB\u64A4\u9500\u6216\u5DF2\u4F7F\u7528\u3002",
      recoveryHint: "\u8BF7\u5411\u5BB6\u5EAD\u7EC4\u7BA1\u7406\u5458\u91CD\u65B0\u83B7\u53D6\u6700\u65B0\u5165\u7EC4\u5305\u6216\u9080\u8BF7\u7801\u3002"
    },
    en: {
      title: "Invalid enrollment code",
      detail: "The enrollment code may be mistyped, revoked, or already consumed.",
      recoveryHint: "Request a fresh join package or enrollment code from the family admin."
    }
  },
  enrollment_code_expired: {
    category: "auth",
    zh: {
      title: "\u5165\u7EC4\u9080\u8BF7\u7801\u5DF2\u8FC7\u671F",
      detail: "\u4E00\u6B21\u6027\u5165\u7EC4\u7801\u5DF2\u8D85\u8FC7\u6709\u6548\u671F\u3002",
      recoveryHint: "\u8BF7\u7BA1\u7406\u5458\u5728\u5BB6\u5EAD\u4EEA\u8868\u76D8\u91CD\u65B0\u751F\u6210\u9080\u8BF7\u7801\u3002"
    },
    en: {
      title: "Enrollment code expired",
      detail: "The one-time enrollment code has passed its expiration time.",
      recoveryHint: "Ask the family admin to issue a new enrollment code in the dashboard."
    }
  },
  family_seat_limit_reached: {
    category: "governance",
    zh: {
      title: "\u5BB6\u5EAD\u7EC4\u6210\u5458\u5E2D\u4F4D\u5DF2\u6EE1",
      detail: "\u5F53\u524D\u5BB6\u5EAD\u7EC4\u5DF2\u8FBE\u5230\u5E2D\u4F4D\u4E0A\u9650\u3002",
      recoveryHint: "\u5982\u9700\u66F4\u6362\u6210\u5458\uFF0C\u8BF7\u5148\u7531\u7BA1\u7406\u5458\u505C\u7528\u6216\u79FB\u9664\u95F2\u7F6E\u5E2D\u4F4D\uFF08\u7559\u610F 12 \u4E2A\u6708\u51B7\u5374\u671F\uFF09\u3002"
    },
    en: {
      title: "Family seat limit reached",
      detail: "This family group has reached its maximum seat capacity.",
      recoveryHint: "Ask the admin to free an unused seat first (mind the 12-month Google Play cooldown)."
    }
  },
  last_admin_protected: {
    category: "governance",
    zh: {
      title: "\u65E0\u6CD5\u79FB\u9664\u6700\u540E\u4E00\u4F4D\u7BA1\u7406\u5458",
      detail: "\u5BB6\u5EAD\u7EC4\u5FC5\u987B\u81F3\u5C11\u4FDD\u7559\u4E00\u540D\u7BA1\u7406\u5458\u4EE5\u7EF4\u6301\u6CBB\u7406\u4E0E\u5E94\u6025\u6062\u590D\u80FD\u529B\u3002",
      recoveryHint: "\u8BF7\u5148\u6307\u5B9A\u53E6\u4E00\u4F4D\u6210\u5458\u4E3A\u7BA1\u7406\u5458\u540E\u518D\u6267\u884C\u6B64\u64CD\u4F5C\u3002"
    },
    en: {
      title: "Cannot demote or remove the last admin",
      detail: "At least one admin must remain in the family group for governance and recovery.",
      recoveryHint: "Promote another member to admin before making this change."
    }
  },
  grant_not_pending: {
    category: "governance",
    zh: {
      title: "\u8D85\u989D\u7533\u8BF7\u5DF2\u7ED3\u675F",
      detail: "\u8BE5\u7533\u8BF7\u5DF2\u88AB\u6279\u51C6\u3001\u62D2\u7EDD\u3001\u64A4\u56DE\u6216\u8FC7\u671F\u3002",
      recoveryHint: "\u8BF7\u5237\u65B0\u7533\u8BF7\u5217\u8868\u67E5\u770B\u6700\u65B0\u7ED3\u679C\u3002"
    },
    en: {
      title: "Override grant is no longer pending",
      detail: "This request has already been approved, rejected, withdrawn, or expired.",
      recoveryHint: "Refresh the grants list to view the latest status."
    }
  },
  grant_duplicate_pending: {
    category: "governance",
    zh: {
      title: "\u5DF2\u6709\u5F85\u5BA1\u6279\u7684\u540C\u7C7B\u7533\u8BF7",
      detail: "\u5F53\u524D\u914D\u989D\u6C60\u5DF2\u5B58\u5728\u5C1A\u672A\u7ED3\u675F\u7684\u8D85\u989D\u7533\u8BF7\u3002",
      recoveryHint: "\u8BF7\u7B49\u5F85\u540C\u7EC4\u6295\u7968\u7ED3\u679C\uFF0C\u6216\u5148\u64A4\u56DE\u539F\u7533\u8BF7\u540E\u518D\u63D0\u4EA4\u3002"
    },
    en: {
      title: "Duplicate pending override request",
      detail: "You already have an active pending request for this quota bucket.",
      recoveryHint: "Wait for peer votes or withdraw the existing request first."
    }
  },
  grant_expired: {
    category: "governance",
    zh: {
      title: "\u8D85\u989D\u7533\u8BF7\u5DF2\u8FC7\u671F",
      detail: "\u8BE5\u7533\u8BF7\u5728\u6709\u6548\u6295\u7968\u7A97\u53E3\u5185\u672A\u51D1\u9F50\u6240\u9700\u7968\u6570\u3002",
      recoveryHint: "\u5982\u4ECD\u9700\u52A0\u91CF\uFF0C\u8BF7\u91CD\u65B0\u53D1\u8D77\u7533\u8BF7\u5E76\u5728\u5BB6\u5EAD\u7FA4\u5185\u63D0\u9192\u6295\u7968\u3002"
    },
    en: {
      title: "Override request expired",
      detail: "The request did not reach quorum before its expiration window.",
      recoveryHint: "Submit a new request if additional quota is still needed."
    }
  },
  grant_not_found: {
    category: "governance",
    zh: {
      title: "\u672A\u627E\u5230\u5BF9\u5E94\u8D85\u989D\u7533\u8BF7",
      detail: "\u7533\u8BF7\u7F16\u53F7\u4E0D\u5B58\u5728\u6216\u4E0D\u5C5E\u4E8E\u5F53\u524D\u5BB6\u5EAD\u7EC4\u3002",
      recoveryHint: "\u8BF7\u5237\u65B0\u5217\u8868\u540E\u91CD\u8BD5\u3002"
    },
    en: {
      title: "Override request not found",
      detail: "The requested grant ID does not exist in this family group.",
      recoveryHint: "Refresh the list and try again."
    }
  },
  grant_already_voted: {
    category: "governance",
    zh: {
      title: "\u60A8\u5DF2\u6295\u8FC7\u7968",
      detail: "\u6BCF\u4F4D\u6210\u5458\u5BF9\u540C\u4E00\u6761\u8D85\u989D\u7533\u8BF7\u53EA\u80FD\u6295\u7968\u4E00\u6B21\u3002",
      recoveryHint: "\u65E0\u9700\u91CD\u590D\u64CD\u4F5C\uFF0C\u7B49\u5F85\u5176\u4ED6\u6210\u5458\u5B8C\u6210\u8868\u51B3\u5373\u53EF\u3002"
    },
    en: {
      title: "Already voted on this request",
      detail: "Each member can cast only one vote per override grant.",
      recoveryHint: "No further action needed; wait for remaining votes."
    }
  },
  grant_withdraw_forbidden: {
    category: "governance",
    zh: {
      title: "\u65E0\u6743\u64A4\u56DE\u6B64\u7533\u8BF7",
      detail: "\u4EC5\u7533\u8BF7\u53D1\u8D77\u4EBA\u672C\u4EBA\u53EF\u64A4\u56DE\u5F85\u5BA1\u6279\u7684\u8D85\u989D\u7533\u8BF7\u3002",
      recoveryHint: "\u5982\u9700\u62D2\u7EDD\u4ED6\u4EBA\u7533\u8BF7\uFF0C\u8BF7\u4F7F\u7528\u6295\u7968\u62D2\u7EDD\u6309\u94AE\u3002"
    },
    en: {
      title: "Not allowed to withdraw this grant",
      detail: "Only the original requester can withdraw a pending override grant.",
      recoveryHint: "Use the reject vote action instead if reviewing another member's request."
    }
  },
  chat_room_forbidden: {
    category: "security",
    zh: {
      title: "\u65E0\u6743\u8BBF\u95EE\u8BE5\u7AEF\u5230\u7AEF\u52A0\u5BC6\u804A\u5929\u5BA4",
      detail: "\u5F53\u524D\u8D26\u53F7\u4E0D\u5728\u8BE5\u623F\u95F4\u6210\u5458\u540D\u5355\u4E2D\u3002",
      recoveryHint: "\u8BF7\u8054\u7CFB\u623F\u95F4\u53D1\u8D77\u4EBA\u786E\u8BA4\u6210\u5458\u6743\u9650\u3002"
    },
    en: {
      title: "Access denied to E2EE chat room",
      detail: "Your account is not a member of this encrypted room.",
      recoveryHint: "Ask the room creator to verify room membership."
    }
  },
  chat_room_full: {
    category: "governance",
    zh: {
      title: "\u804A\u5929\u5BA4\u4EBA\u6570\u5DF2\u8FBE\u4E0A\u9650",
      detail: "\u8BE5\u623F\u95F4\u5DF2\u8FBE\u5230\u5141\u8BB8\u7684\u6700\u5927\u6210\u5458\u6570\u91CF\u3002",
      recoveryHint: "\u8BF7\u4F7F\u7528\u5BB6\u5EAD\u5168\u5458\u9891\u9053\u6216\u521B\u5EFA\u65B0\u7684\u534F\u4F5C\u623F\u95F4\u3002"
    },
    en: {
      title: "Chat room is full",
      detail: "This chat room has reached its maximum participant limit.",
      recoveryHint: "Use the family channel or create a separate room."
    }
  },
  chat_message_too_long: {
    category: "local",
    zh: {
      title: "\u6D88\u606F\u957F\u5EA6\u8D85\u51FA 1,000 \u5B57\u4E0A\u9650",
      detail: "\u4E3A\u786E\u4FDD\u7AEF\u5230\u7AEF\u52A0\u5BC6\u8D1F\u8F7D\u7CBE\u7B80\uFF0C\u5355\u6761\u804A\u5929\u6D88\u606F\u4E0A\u9650\u4E3A 1,000 \u5B57\u7B26\u3002",
      recoveryHint: "\u8BF7\u7CBE\u7B80\u5185\u5BB9\u6216\u62C6\u5206\u4E3A\u4E24\u6761\u6D88\u606F\u53D1\u9001\u3002"
    },
    en: {
      title: "Message exceeds 1,000-character limit",
      detail: "E2EE chat messages are capped at 1,000 characters per message.",
      recoveryHint: "Shorten the message or split it into two messages."
    }
  },
  webhook_ssrf_blocked: {
    category: "security",
    zh: {
      title: "\u901A\u77E5\u5730\u5740\u88AB\u5B89\u5168\u7B56\u7565\u62E6\u622A",
      detail: "\u7981\u6B62\u6307\u5411\u5185\u7F51\u5730\u5740\u3001\u56DE\u73AF\u5730\u5740\u6216\u975E HTTPS \u76EE\u6807\u4EE5\u9632 SSRF \u98CE\u9669\u3002",
      recoveryHint: "\u8BF7\u586B\u5199\u6709\u6548\u7684\u516C\u7F51 HTTPS Webhook \u6216 Telegram Bot API \u5730\u5740\u3002"
    },
    en: {
      title: "Webhook URL blocked by SSRF policy",
      detail: "Private, loopback, or non-HTTPS webhook targets are blocked for security.",
      recoveryHint: "Provide a valid public HTTPS webhook or Telegram Bot API endpoint."
    }
  },
  policy_allocation_exceeded: {
    category: "quota",
    zh: {
      title: "\u6210\u5458\u914D\u989D\u6BD4\u4F8B\u603B\u548C\u8D85\u8FC7 100%",
      detail: "\u6240\u6709\u6D3B\u8DC3\u6210\u5458\u7684\u57FA\u7840\u914D\u989D\u4EFD\u989D\u5408\u8BA1\u4E0D\u80FD\u8D85\u8FC7\u5171\u4EAB\u6C60\u603B\u91CF\u3002",
      recoveryHint: "\u8BF7\u8C03\u4F4E\u90E8\u5206\u6210\u5458\u6BD4\u4F8B\u540E\u518D\u4FDD\u5B58\u7B56\u7565\u3002"
    },
    en: {
      title: "Total member allocation exceeds 100%",
      detail: "The sum of active member base quota shares cannot exceed 100%.",
      recoveryHint: "Reduce one or more member shares before saving."
    }
  },
  policy_burst_invalid: {
    category: "quota",
    zh: {
      title: "\u5F39\u6027\u501F\u7528\u4E0A\u9650\u914D\u7F6E\u65E0\u6548",
      detail: "\u5F39\u6027\u8D85\u989D\u7CFB\u6570\u6216\u4FDD\u7559\u6C60\u95E8\u69DB\u8D85\u51FA\u5B89\u5168\u8303\u56F4\u3002",
      recoveryHint: "\u8BF7\u68C0\u67E5\u5F39\u6027\u501F\u7528\u6BD4\u4F8B\u4E0E\u51BB\u7ED3\u9608\u503C\u540E\u91CD\u65B0\u4FDD\u5B58\u3002"
    },
    en: {
      title: "Invalid elastic burst policy",
      detail: "Burst allowance or elastic freeze floor values are out of valid bounds.",
      recoveryHint: "Review burst and freeze floor limits and save again."
    }
  },
  nonce_replayed: {
    category: "security",
    zh: {
      title: "\u68C0\u6D4B\u5230\u91CD\u590D\u8BF7\u6C42\u51ED\u8BC1",
      detail: "\u4E91\u7AEF\u62D2\u7EDD\u4E86\u91CD\u590D\u7684\u9632\u91CD\u653E Nonce\u3002",
      recoveryHint: "\u8BF7\u91CD\u65B0\u53D1\u8D77\u64CD\u4F5C\uFF1B\u5982\u9891\u7E41\u51FA\u73B0\uFF0C\u8BF7\u68C0\u67E5\u662F\u5426\u5B58\u5728\u591A\u4E2A\u91CD\u590D\u540E\u53F0\u5B9E\u4F8B\u3002"
    },
    en: {
      title: "Duplicate request nonce rejected",
      detail: "The server rejected a replayed anti-replay nonce.",
      recoveryHint: "Retry the action; if frequent, check for duplicate background instances."
    }
  },
  invalid_signature: {
    category: "security",
    zh: {
      title: "\u8BBE\u5907\u7B7E\u540D\u9A8C\u8BC1\u5931\u8D25",
      detail: "\u672C\u5730 Ed25519 \u5BC6\u94A5\u4E0E\u4E91\u7AEF\u767B\u8BB0\u7684\u8BBE\u5907\u516C\u94A5\u4E0D\u5339\u914D\u3002",
      recoveryHint: "\u82E5\u66FE\u91CD\u88C5\u7CFB\u7EDF\u6216\u6E05\u7A7A\u5BC6\u94A5\u5E93\uFF0C\u8BF7\u91CD\u65B0\u6267\u884C\u5165\u7EC4\u6D41\u7A0B\u3002"
    },
    en: {
      title: "Device signature verification failed",
      detail: "Local Ed25519 key does not match the public key registered on the Hub.",
      recoveryHint: "If your vault was reset or migrated, re-enroll this device."
    }
  },
  device_revoked: {
    category: "auth",
    zh: {
      title: "\u5F53\u524D\u8BBE\u5907\u5DF2\u88AB\u5BB6\u5EAD\u7EC4\u540A\u9500",
      detail: "\u7BA1\u7406\u5458\u5DF2\u64A4\u9500\u6B64\u8BBE\u5907\u7684\u540C\u6B65\u6743\u9650\u3002",
      recoveryHint: "\u5982\u9700\u7EE7\u7EED\u4F7F\u7528\uFF0C\u8BF7\u5148\u6E05\u7406\u672C\u5730\u7ED1\u5B9A\u5E76\u5411\u7BA1\u7406\u5458\u7533\u8BF7\u91CD\u65B0\u5165\u7EC4\u3002"
    },
    en: {
      title: "Device has been revoked",
      detail: "A family admin revoked this device's sync credentials.",
      recoveryHint: "Clear local enrollment and request a new join package if needed."
    }
  },
  slot_queue_conflict: {
    category: "quota",
    zh: {
      title: "\u9519\u5CF0\u65F6\u6BB5\u4E0E\u73B0\u6709\u9884\u7EA6\u51B2\u7A81",
      detail: "\u8BE5\u914D\u989D\u6C60\u5728\u6240\u9009\u65F6\u6BB5\u5DF2\u6709\u5176\u4ED6\u91CD\u4EFB\u52A1\u9884\u7EA6\u3002",
      recoveryHint: "\u8BF7\u9009\u62E9\u7A0D\u540E\u65F6\u6BB5\u6216\u5148\u53D1\u8D77\u793C\u8C8C\u63D0\u9192\u8BF7\u6C42\u3002"
    },
    en: {
      title: "Slot reservation conflicts with an existing booking",
      detail: "Another heavy workload slot is already reserved for this bucket and window.",
      recoveryHint: "Pick a later window or send a grace notice first."
    }
  },
  lease_ownership_conflict: {
    category: "security",
    zh: {
      title: "\u65E0\u6743\u64CD\u4F5C\u5176\u4ED6\u8BBE\u5907\u7684\u5E76\u53D1\u79DF\u7EA6",
      detail: "\u8BE5\u91CD\u4EFB\u52A1\u79DF\u7EA6\u7531\u5BB6\u5EAD\u7EC4\u5176\u4ED6\u8BBE\u5907\u6301\u6709\uFF0C\u4E0D\u53EF\u8DE8\u8BBE\u5907\u5F3A\u884C\u4FEE\u6539\u6216\u91CA\u653E\u3002",
      recoveryHint: "\u5982\u9700\u63A5\u529B\u4F7F\u7528\uFF0C\u8BF7\u901A\u8FC7\u6392\u9EA6\u961F\u5217\u53D1\u9001\u793C\u8C8C\u5BBD\u9650\u63D0\u9192\u3002"
    },
    en: {
      title: "Lease belongs to another device",
      detail: "This active heavy workload lease is owned by another device and cannot be modified or released remotely.",
      recoveryHint: "Use the Slot Queue grace-period request to coordinate handover."
    }
  },
  slot_queue_not_found: {
    category: "quota",
    zh: {
      title: "\u672A\u627E\u5230\u9519\u5CF0\u9884\u7EA6\u8BB0\u5F55",
      detail: "\u8BE5\u9884\u7EA6\u53EF\u80FD\u5DF2\u5230\u671F\u6216\u5DF2\u91CA\u653E\u3002",
      recoveryHint: "\u8BF7\u5237\u65B0\u961F\u5217\u72B6\u6001\u3002"
    },
    en: {
      title: "Slot queue entry not found",
      detail: "The reservation may have already expired or been released.",
      recoveryHint: "Refresh the slot queue list."
    }
  },
  prompt_credits_drop: {
    category: "quota",
    zh: {
      title: "\u68C0\u6D4B\u5230 Prompt Credits \u5F02\u5E38\u6263\u51CF",
      detail: "\u514D\u8D39\u914D\u989D\u53EF\u80FD\u5DF2\u8017\u5C3D\u5E76\u89E6\u53D1\u4ED8\u8D39\u79EF\u5206\u6D88\u8017\uFF0C\u96F6\u70B9\u9501\u5B9A\u4FDD\u62A4\u5DF2\u542F\u52A8\u3002",
      recoveryHint: "\u8BF7\u6682\u505C\u9AD8\u8017\u4EFB\u52A1\uFF0C\u6838\u5BF9 Google AI \u8D26\u5355\u8D85\u989D\u5F00\u5173\uFF0C\u5F85\u914D\u989D\u7A97\u53E3\u91CD\u7F6E\u540E\u518D\u7EE7\u7EED\u3002"
    },
    en: {
      title: "Unexpected Prompt Credits drop detected",
      detail: "Quota may have spilled into paid Prompt Credits; Zero-Credit-Burn lock is now active.",
      recoveryHint: "Pause heavy tasks, verify Google AI overage settings, and wait for the quota window to reset."
    }
  },
  ls_offline: {
    category: "local",
    zh: {
      title: "\u672A\u68C0\u6D4B\u5230\u8FD0\u884C\u4E2D\u7684\u672C\u5730 Antigravity \u670D\u52A1",
      detail: "Language Server \u5C1A\u672A\u542F\u52A8\u6216\u5904\u4E8E\u91CD\u542F\u4E2D\uFF0C\u5F53\u524D\u65E0\u6CD5\u8BFB\u53D6\u5B9E\u65F6\u914D\u989D\u3002",
      recoveryHint: "\u8BF7\u5148\u6253\u5F00 Antigravity IDE/CLI\uFF0C\u7A0D\u5019\u6570\u79D2\u540E\u70B9\u51FB\u5237\u65B0\u3002"
    },
    en: {
      title: "Local Antigravity Language Server offline",
      detail: "The local Language Server is not running or is still starting up.",
      recoveryHint: "Open Antigravity IDE/CLI and refresh after a few seconds."
    }
  },
  ls_schema_drift: {
    category: "local",
    zh: {
      title: "\u68C0\u6D4B\u5230\u65B0\u7248 Antigravity \u534F\u8BAE\u5B57\u6BB5\u53D8\u5316",
      detail: "\u672C\u5730 Protobuf \u5143\u6570\u636E\u4E2D\u51FA\u73B0\u672A\u8BC6\u522B\u7684\u5B57\u6BB5\u7F16\u53F7\uFF0C\u53EF\u80FD\u5F71\u54CD\u7CBE\u786E\u8D39\u7528\u6821\u51C6\u3002",
      recoveryHint: "\u57FA\u7840\u5B98\u65B9\u4F59\u91CF\u4ECD\u53EF\u6B63\u5E38\u8BFB\u53D6\uFF1B\u5EFA\u8BAE\u68C0\u67E5\u662F\u5426\u6709\u65B0\u7248 agy-family-control \u66F4\u65B0\u3002"
    },
    en: {
      title: "Antigravity metadata schema drift detected",
      detail: "Unknown Protobuf wire tags were observed in local metadata, which may affect precision calibration.",
      recoveryHint: "Official quota remaining still works; check for an agy-family-control update."
    }
  },
  config_corrupted: {
    category: "local",
    zh: {
      title: "\u672C\u5730\u914D\u7F6E\u6587\u4EF6\u635F\u574F\uFF0C\u5DF2\u81EA\u52A8\u5907\u4EFD\u5E76\u62A2\u6551",
      detail: "\u539F config.json \u5B58\u5728\u683C\u5F0F\u9519\u8BEF\uFF0C\u5DF2\u4FDD\u7559\u5907\u4EFD\u81F3 config.json.bak\u3002",
      recoveryHint: "\u8BF7\u6253\u5F00\u63D2\u4EF6\u8BBE\u7F6E\u68C0\u67E5\u5BB6\u5EAD\u7EC4\u914D\u7F6E\u4E0E\u504F\u597D\u9009\u9879\u662F\u5426\u5B8C\u6574\u3002"
    },
    en: {
      title: "Local config corrupted; backed up and salvaged",
      detail: "The previous config.json failed validation and was preserved as config.json.bak.",
      recoveryHint: "Open settings to verify your family binding and preferences."
    }
  },
  vault_unavailable: {
    category: "local",
    zh: {
      title: "Windows DPAPI \u5BC6\u94A5\u5E93\u6682\u4E0D\u53EF\u7528",
      detail: "\u65E0\u6CD5\u89E3\u5BC6\u672C\u5730\u8BBE\u5907\u5BC6\u94A5\u6216\u5BB6\u5EAD\u7EC4\u7AEF\u5230\u7AEF\u5BC6\u94A5\u3002",
      recoveryHint: "\u8BF7\u786E\u8BA4\u4EE5\u540C\u4E00 Windows \u7528\u6237\u8EAB\u4EFD\u8FD0\u884C\uFF0C\u4E14\u672A\u88AB\u5B89\u5168\u8F6F\u4EF6\u62E6\u622A PowerShell DPAPI \u8C03\u7528\u3002"
    },
    en: {
      title: "Windows DPAPI vault unavailable",
      detail: "Unable to decrypt local device or family E2EE keys via Windows DPAPI.",
      recoveryHint: "Verify you are running under the same Windows user account and security tools are not blocking DPAPI."
    }
  },
  network_unreachable: {
    category: "network",
    zh: {
      title: "\u65E0\u6CD5\u8FDE\u63A5\u5BB6\u5EAD\u7EC4\u4E91\u7AEF\u4E2D\u5FC3",
      detail: "\u7F51\u7EDC\u8BF7\u6C42\u8D85\u65F6\u6216\u8FDE\u63A5\u4E2D\u65AD\uFF0C\u5F53\u524D\u7EE7\u7EED\u4F7F\u7528\u672C\u5730\u62A4\u680F\u515C\u5E95\u4FDD\u62A4\u3002",
      recoveryHint: "\u8BF7\u68C0\u67E5\u7F51\u7EDC\u8FDE\u63A5\u6216\u7CFB\u7EDF\u4EE3\u7406\u8BBE\u7F6E\uFF1B\u7F51\u7EDC\u6062\u590D\u540E\u672C\u5730\u961F\u5217\u4F1A\u81EA\u52A8\u8865\u4F20\u3002"
    },
    en: {
      title: "Family Hub unreachable",
      detail: "Network connection failed or timed out; local quota guardrails remain active.",
      recoveryHint: "Check your internet connection or proxy settings; queued metrics will sync once back online."
    }
  },
  proxy_failed: {
    category: "network",
    zh: {
      title: "\u4EE3\u7406\u8FDE\u63A5\u5931\u8D25",
      detail: "\u901A\u8FC7\u5F53\u524D HTTP/HTTPS \u4EE3\u7406\u8BBF\u95EE\u4E91\u7AEF\u4E2D\u5FC3\u5931\u8D25\u3002",
      recoveryHint: "\u8BF7\u6838\u5BF9\u63D2\u4EF6\u4EE3\u7406\u5730\u5740\u6216\u7CFB\u7EDF\u4EE3\u7406\u7AEF\u53E3\uFF0C\u786E\u8BA4\u4EE3\u7406\u5BA2\u6237\u7AEF\u6B63\u5E38\u8FD0\u884C\u3002"
    },
    en: {
      title: "Outbound proxy connection failed",
      detail: "Connecting to the Family Hub through the configured HTTP/HTTPS proxy failed.",
      recoveryHint: "Verify your proxy URL or local proxy client status."
    }
  },
  http_400: {
    category: "local",
    zh: {
      title: "\u8BF7\u6C42\u53C2\u6570\u683C\u5F0F\u6709\u8BEF (HTTP 400)",
      detail: "\u4E91\u7AEF\u62D2\u7EDD\u4E86\u672C\u6B21\u8BF7\u6C42\u7684\u53C2\u6570\u683C\u5F0F\uFF0C\u53EF\u80FD\u5B58\u5728\u7248\u672C\u4E0D\u5339\u914D\u3002",
      recoveryHint: "\u8BF7\u786E\u8BA4\u63D2\u4EF6\u4E0E\u4E91\u7AEF Hub \u5747\u5DF2\u5347\u7EA7\u81F3\u517C\u5BB9\u7248\u672C\u3002"
    },
    en: {
      title: "Invalid request payload (HTTP 400)",
      detail: "The server rejected the payload format, possibly due to a version mismatch.",
      recoveryHint: "Ensure both client plugin and Family Hub are on compatible versions."
    }
  },
  http_401: {
    category: "auth",
    zh: {
      title: "\u8EAB\u4EFD\u6216\u7B7E\u540D\u8BA4\u8BC1\u5931\u8D25 (HTTP 401)",
      detail: "\u5F53\u524D\u8BBE\u5907\u51ED\u8BC1\u65E0\u6548\u3001\u5DF2\u8FC7\u671F\u6216\u7CFB\u7EDF\u65F6\u95F4\u504F\u5DEE\u8FC7\u5927\u3002",
      recoveryHint: "\u8BF7\u5148\u8FD0\u884C\u5065\u5EB7\u4F53\u68C0\u6838\u5BF9\u7CFB\u7EDF\u65F6\u949F\u4E0E\u8BBE\u5907\u7ED1\u5B9A\u72B6\u6001\u3002"
    },
    en: {
      title: "Authentication failed (HTTP 401)",
      detail: "Device credentials or signature were rejected, or local clock drifted.",
      recoveryHint: "Run Health Doctor to verify clock offset and device enrollment."
    }
  },
  http_403: {
    category: "security",
    zh: {
      title: "\u6743\u9650\u4E0D\u8DB3\u6216\u8BBF\u95EE\u53D7\u9650 (HTTP 403)",
      detail: "\u5F53\u524D\u8D26\u53F7\u6216\u8BBE\u5907\u65E0\u6743\u6267\u884C\u6B64\u64CD\u4F5C\u3002",
      recoveryHint: "\u8BF7\u786E\u8BA4\u6210\u5458\u89D2\u8272\u6743\u9650\u6216\u8BBE\u5907\u672A\u88AB\u7BA1\u7406\u5458\u505C\u7528\u3002"
    },
    en: {
      title: "Access forbidden (HTTP 403)",
      detail: "This account or device does not have permission for the requested action.",
      recoveryHint: "Verify your member role or device status with the family admin."
    }
  },
  http_404: {
    category: "network",
    zh: {
      title: "\u4E91\u7AEF\u63A5\u53E3\u6216\u8D44\u6E90\u4E0D\u5B58\u5728 (HTTP 404)",
      detail: "\u6240\u8BF7\u6C42\u7684\u4E91\u7AEF\u63A5\u53E3\u5730\u5740\u672A\u627E\u5230\uFF0C\u53EF\u80FD\u670D\u52A1\u7AEF\u5C1A\u672A\u5347\u7EA7\u3002",
      recoveryHint: "\u8BF7\u68C0\u67E5 Hub \u5730\u5740\u914D\u7F6E\uFF0C\u5E76\u786E\u8BA4\u4E91\u7AEF Worker \u5DF2\u90E8\u7F72\u6700\u65B0\u7248\u672C\u3002"
    },
    en: {
      title: "Endpoint or resource not found (HTTP 404)",
      detail: "The requested Hub endpoint was not found; the server may need an upgrade.",
      recoveryHint: "Verify your Hub URL and confirm the Worker is deployed with the latest version."
    }
  },
  http_409: {
    category: "governance",
    zh: {
      title: "\u64CD\u4F5C\u72B6\u6001\u51B2\u7A81 (HTTP 409)",
      detail: "\u8BE5\u8D44\u6E90\u72B6\u6001\u5DF2\u88AB\u5176\u4ED6\u64CD\u4F5C\u66F4\u65B0\u3002",
      recoveryHint: "\u8BF7\u5237\u65B0\u9875\u9762\u540E\u91CD\u65B0\u5C1D\u8BD5\u3002"
    },
    en: {
      title: "State conflict (HTTP 409)",
      detail: "The target resource was modified concurrently.",
      recoveryHint: "Refresh and retry your action."
    }
  },
  http_413: {
    category: "network",
    zh: {
      title: "\u5355\u6B21\u4E0A\u4F20\u6570\u636E\u5305\u8D85\u9650 (HTTP 413)",
      detail: "\u8BF7\u6C42\u4F53\u8D85\u8FC7\u4E86\u5B89\u5168\u5B57\u8282\u4E0A\u9650\u3002",
      recoveryHint: "\u7CFB\u7EDF\u5DF2\u542F\u7528\u81EA\u52A8\u5206\u7247\u7EED\u4F20\uFF0C\u7A0D\u540E\u5C06\u81EA\u52A8\u62C6\u5305\u5B8C\u6210\u540C\u6B65\u3002"
    },
    en: {
      title: "Payload too large (HTTP 413)",
      detail: "The request body exceeded the maximum allowed size.",
      recoveryHint: "Automatic chunked sync will split and drain pending events on the next cycle."
    }
  },
  http_429: {
    category: "network",
    zh: {
      title: "\u4E91\u7AEF\u9650\u6D41\u4FDD\u62A4 (HTTP 429)",
      detail: "\u8BF7\u6C42\u8FC7\u4E8E\u9891\u7E41\uFF0C\u4E91\u7AEF\u5DF2\u6682\u65F6\u9650\u901F\u3002",
      recoveryHint: "\u65E0\u9700\u624B\u52A8\u64CD\u4F5C\uFF0C\u540E\u53F0\u540C\u6B65\u4F1A\u5728\u51B7\u5374\u540E\u81EA\u52A8\u91CD\u8BD5\u3002"
    },
    en: {
      title: "Too many requests (HTTP 429)",
      detail: "The Hub rate limiter temporarily throttled requests.",
      recoveryHint: "Background sync will retry automatically after backoff."
    }
  },
  http_500: {
    category: "network",
    zh: {
      title: "\u4E91\u7AEF\u670D\u52A1\u5185\u90E8\u9519\u8BEF (HTTP 500)",
      detail: "\u5BB6\u5EAD\u7EC4\u4E91\u7AEF\u4E2D\u5FC3\u5904\u7406\u8BF7\u6C42\u65F6\u53D1\u751F\u5F02\u5E38\u3002",
      recoveryHint: "\u672C\u5730\u914D\u989D\u62A4\u680F\u4E0D\u53D7\u5F71\u54CD\uFF1B\u8BF7\u7A0D\u540E\u91CD\u8BD5\u6216\u67E5\u770B\u4E91\u7AEF Worker \u65E5\u5FD7\u3002"
    },
    en: {
      title: "Family Hub internal error (HTTP 500)",
      detail: "The Family Hub encountered an internal error while handling the request.",
      recoveryHint: "Local guardrails remain active; retry shortly or inspect Worker logs."
    }
  },
  http_502: {
    category: "network",
    zh: {
      title: "\u4E91\u7AEF\u7F51\u5173\u6682\u4E0D\u53EF\u7528 (HTTP 502)",
      detail: "\u4E0A\u6E38\u7F51\u7EDC\u6216\u4EE3\u7406\u94FE\u8DEF\u8FD4\u56DE\u4E86\u65E0\u6548\u7F51\u5173\u54CD\u5E94\u3002",
      recoveryHint: "\u8BF7\u68C0\u67E5\u7F51\u7EDC/\u4EE3\u7406\u5E76\u7A0D\u540E\u91CD\u8BD5\u3002"
    },
    en: {
      title: "Bad gateway (HTTP 502)",
      detail: "An upstream proxy or edge gateway returned an invalid response.",
      recoveryHint: "Check your network or proxy and retry shortly."
    }
  },
  http_503: {
    category: "network",
    zh: {
      title: "\u4E91\u7AEF\u670D\u52A1\u6682\u65F6\u7EF4\u62A4\u4E2D (HTTP 503)",
      detail: "\u5BB6\u5EAD\u7EC4\u4E2D\u5FC3\u6682\u65F6\u8FC7\u8F7D\u6216\u6B63\u5728\u90E8\u7F72\u66F4\u65B0\u3002",
      recoveryHint: "\u672C\u5730\u62A4\u680F\u4ECD\u6B63\u5E38\u5DE5\u4F5C\uFF0C\u7A0D\u540E\u5C06\u81EA\u52A8\u6062\u590D\u540C\u6B65\u3002"
    },
    en: {
      title: "Service temporarily unavailable (HTTP 503)",
      detail: "The Family Hub is temporarily overloaded or deploying an update.",
      recoveryHint: "Local protection continues; sync will recover automatically."
    }
  },
  http_504: {
    category: "network",
    zh: {
      title: "\u4E91\u7AEF\u8BF7\u6C42\u8D85\u65F6 (HTTP 504)",
      detail: "\u7B49\u5F85\u4E91\u7AEF\u4E2D\u5FC3\u54CD\u5E94\u8D85\u65F6\u3002",
      recoveryHint: "\u8BF7\u68C0\u67E5\u7F51\u7EDC\u5EF6\u8FDF\u6216\u4EE3\u7406\u8282\u70B9\u72B6\u6001\u540E\u91CD\u8BD5\u3002"
    },
    en: {
      title: "Gateway timeout (HTTP 504)",
      detail: "Timed out waiting for a response from the Family Hub.",
      recoveryHint: "Check network latency or switch proxy node, then retry."
    }
  }
});
var LIST_KNOWN_ERROR_CODES = Object.freeze(Object.keys(ERROR_CODE_DICTIONARY));

// ../core/dist/diagnostics.js
import fs14 from "node:fs";
import path13 from "node:path";

// ../core/src/bucket-labels.ts
var KNOWN_BUCKETS = {
  "gemini-5h": {
    bucketId: "gemini-5h",
    group: "gemini",
    windowKind: "5h",
    titleZh: "Gemini \u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    titleEn: "Gemini \xB7 5-Hour Limit",
    shortZh: "Gemini 5\u5C0F\u65F6",
    shortEn: "Gemini 5h",
    windowZh: "5\u5C0F\u65F6\u9650\u989D",
    windowEn: "5-Hour Limit",
    modelsZh: "Gemini 4 Neon\u3001Gemini Pro\u3001Flash \u7B49 Google \u6A21\u578B",
    modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models"
  },
  "gemini-weekly": {
    bucketId: "gemini-weekly",
    group: "gemini",
    windowKind: "weekly",
    titleZh: "Gemini \u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    titleEn: "Gemini \xB7 Weekly Limit (7d Rolling)",
    shortZh: "Gemini \u5468\u9650\u989D",
    shortEn: "Gemini Weekly",
    windowZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Gemini 4 Neon\u3001Gemini Pro\u3001Flash \u7B49 Google \u6A21\u578B",
    modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models"
  },
  "3p-5h": {
    bucketId: "3p-5h",
    group: "3p",
    windowKind: "5h",
    titleZh: "Claude / GPT \u7B2C\u4E09\u65B9\u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    titleEn: "Claude / GPT \xB7 5-Hour Limit",
    shortZh: "Claude/GPT 5\u5C0F\u65F6",
    shortEn: "Claude/GPT 5h",
    windowZh: "5\u5C0F\u65F6\u9650\u989D",
    windowEn: "5-Hour Limit",
    modelsZh: "Claude Opus / Sonnet\u3001GPT \u7B49\u7B2C\u4E09\u65B9\u6A21\u578B",
    modelsEn: "Claude Opus / Sonnet, GPT & third-party models"
  },
  "3p-weekly": {
    bucketId: "3p-weekly",
    group: "3p",
    windowKind: "weekly",
    titleZh: "Claude / GPT \u7B2C\u4E09\u65B9\u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    titleEn: "Claude / GPT \xB7 Weekly Limit (7d Rolling)",
    shortZh: "Claude/GPT \u5468\u9650\u989D",
    shortEn: "Claude/GPT Weekly",
    windowZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Claude Opus / Sonnet\u3001GPT \u7B49\u7B2C\u4E09\u65B9\u6A21\u578B",
    modelsEn: "Claude Opus / Sonnet, GPT & third-party models"
  },
  "argon-5h": {
    bucketId: "argon-5h",
    group: "argon",
    windowKind: "5h",
    titleZh: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    titleEn: "Frontier Experimental \xB7 5-Hour Limit",
    shortZh: "\u5B9E\u9A8C\u6A21\u578B 5\u5C0F\u65F6",
    shortEn: "Experimental 5h",
    windowZh: "5\u5C0F\u65F6\u9650\u989D",
    windowEn: "5-Hour Limit",
    modelsZh: "Gemini 4 Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
    modelsEn: "Gemini 4 Argon & frontier experimental models"
  },
  "argon-weekly": {
    bucketId: "argon-weekly",
    group: "argon",
    windowKind: "weekly",
    titleZh: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    titleEn: "Frontier Experimental \xB7 Weekly Limit (7d Rolling)",
    shortZh: "\u5B9E\u9A8C\u6A21\u578B \u5468\u9650\u989D",
    shortEn: "Experimental Weekly",
    windowZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    windowEn: "Weekly Limit (7d Rolling)",
    modelsZh: "Gemini 4 Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
    modelsEn: "Gemini 4 Argon & frontier experimental models"
  }
};
var UNIFIED_ARGON_BUCKET_LABELS2 = Object.freeze({
  zh: {
    groupName: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
    shortGroup: "\u5B9E\u9A8C\u6A21\u578B",
    fiveHourTitle: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 5\u5C0F\u65F6\u9650\u989D",
    weeklyTitle: "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B \xB7 \u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    models: "Gemini 4 Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B"
  },
  en: {
    groupName: "Frontier Experimental",
    shortGroup: "Experimental",
    fiveHourTitle: "Frontier Experimental \xB7 5-Hour Limit",
    weeklyTitle: "Frontier Experimental \xB7 Weekly Limit (7d Rolling)",
    models: "Gemini 4 Argon & frontier experimental models"
  }
});
var WINDOW_LABELS = {
  "5h": {
    fullZh: "5\u5C0F\u65F6\u9650\u989D",
    fullEn: "5-Hour Limit",
    shortZh: "5\u5C0F\u65F6",
    shortEn: "5h"
  },
  weekly: {
    fullZh: "\u5468\u9650\u989D\uFF087\u5929\u6EDA\u52A8\uFF09",
    fullEn: "Weekly Limit (7d Rolling)",
    shortZh: "\u5468\u9650\u989D",
    shortEn: "Weekly"
  },
  other: {
    fullZh: "\u914D\u989D\u9650\u989D",
    fullEn: "Quota Limit",
    shortZh: "\u9650\u989D",
    shortEn: "Limit"
  }
};
var UPPERCASE_TOKENS = /* @__PURE__ */ new Set(["gpt", "ai", "oss", "llm", "api"]);
var EN_MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
];
var DAY_MS = 864e5;
function formatSlugTokens(slug) {
  return slug.split(/[._-]+/).map((part) => part.trim()).filter((part) => part.length > 0 && part !== "3p").map((part) => {
    const lower = part.toLowerCase();
    if (UPPERCASE_TOKENS.has(lower)) {
      return lower.toUpperCase();
    }
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  }).join(" ");
}
function detectBucketGroup(normalized) {
  if (normalized.includes("argon")) {
    return "argon";
  }
  if (normalized.includes("gemini")) {
    return "gemini";
  }
  if (/^(?:3p|claude|gpt|openai|anthropic)(?:$|[._-])/.test(normalized)) {
    return "3p";
  }
  return "other";
}
function detectWindowKind(normalized) {
  if (/(?:^|[._-])(?:5h|5hr|5-hour|hourly)(?:$|[._-])/.test(normalized)) {
    return "5h";
  }
  if (/(?:^|[._-])(?:weekly|week|7d)(?:$|[._-])/.test(normalized)) {
    return "weekly";
  }
  return "other";
}
function isFlowBucket2(bucketId) {
  if (typeof bucketId !== "string") {
    return false;
  }
  return bucketId.trim().toLowerCase().includes("flow");
}
function describeBucket(bucketId) {
  const normalized = typeof bucketId === "string" ? bucketId.trim().toLowerCase() : "";
  const known = KNOWN_BUCKETS[normalized];
  if (known) {
    return known;
  }
  const group = detectBucketGroup(normalized);
  const windowKind = detectWindowKind(normalized);
  const win = WINDOW_LABELS[windowKind];
  const withoutPrefix = normalized.replace(/^3p(?:[._-]+|$)/, "");
  const withoutWindow = withoutPrefix.replace(
    /(?:^|[._-]+)(?:5h|5hr|5-hour|hourly|weekly|week|7d)(?=$|[._-]+)/g,
    ""
  );
  const readableBase = formatSlugTokens(withoutWindow);
  if (group === "gemini") {
    const labelEn = readableBase ? /^gemini\b/i.test(readableBase) ? readableBase : `Gemini ${readableBase}` : "Gemini";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelEn} \u6A21\u578B \xB7 ${win.fullZh}`,
      titleEn: `${labelEn} \xB7 ${win.fullEn}`,
      shortZh: `${labelEn} ${win.shortZh}`,
      shortEn: `${labelEn} ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Gemini 4 Neon\u3001Gemini Pro\u3001Flash \u7B49 Google \u6A21\u578B",
      modelsEn: "Gemini 4 Neon, Gemini Pro, Flash & Google models"
    };
  }
  if (group === "3p") {
    const labelZh = readableBase ? `${readableBase} \u7B2C\u4E09\u65B9\u6A21\u578B` : "Claude / GPT \u7B2C\u4E09\u65B9\u6A21\u578B";
    const shortBaseZh = readableBase || "Claude/GPT";
    const labelEn = readableBase || "Claude / GPT";
    const shortBaseEn = readableBase || "Claude/GPT";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelZh} \xB7 ${win.fullZh}`,
      titleEn: `${labelEn} \xB7 ${win.fullEn}`,
      shortZh: `${shortBaseZh} ${win.shortZh}`,
      shortEn: `${shortBaseEn} ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Claude Opus / Sonnet\u3001GPT \u7B49\u7B2C\u4E09\u65B9\u6A21\u578B",
      modelsEn: "Claude Opus / Sonnet, GPT & third-party models"
    };
  }
  if (group === "argon") {
    const suffix = readableBase.replace(/^argon\s*/i, "").trim();
    const labelZh = suffix ? `\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B (${suffix})` : "\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B";
    const labelEn = suffix ? `Frontier Experimental (${suffix})` : "Frontier Experimental";
    return {
      bucketId: normalized,
      group,
      windowKind,
      titleZh: `${labelZh} \xB7 ${win.fullZh}`,
      titleEn: `${labelEn} \xB7 ${win.fullEn}`,
      shortZh: `\u5B9E\u9A8C\u6A21\u578B ${win.shortZh}`,
      shortEn: `Experimental ${win.shortEn}`,
      windowZh: win.fullZh,
      windowEn: win.fullEn,
      modelsZh: "Argon \u7B49\u524D\u6CBF\u5B9E\u9A8C\u6A21\u578B",
      modelsEn: "Argon & frontier experimental models"
    };
  }
  const genericZh = readableBase ? `${readableBase} \u6A21\u578B` : "\u6A21\u578B\u914D\u989D\u6C60";
  const genericShortZh = readableBase || "\u6A21\u578B\u6C60";
  const genericEn = readableBase || "Model Pool";
  return {
    bucketId: normalized,
    group: "other",
    windowKind,
    titleZh: `${genericZh} \xB7 ${win.fullZh}`,
    titleEn: `${genericEn} \xB7 ${win.fullEn}`,
    shortZh: `${genericShortZh} ${win.shortZh}`,
    shortEn: `${genericEn} ${win.shortEn}`,
    windowZh: win.fullZh,
    windowEn: win.fullEn,
    modelsZh: readableBase ? `${readableBase} \u7CFB\u5217\u6A21\u578B` : "Antigravity \u52A8\u6001\u914D\u989D\u6C60\u6A21\u578B",
    modelsEn: readableBase ? `${readableBase} models` : "Antigravity dynamic quota pool models"
  };
}
function formatBucketTitle2(bucketId, locale, variant = "full") {
  const meta = describeBucket(bucketId);
  if (locale === "en") {
    return variant === "short" ? meta.shortEn : meta.titleEn;
  }
  return variant === "short" ? meta.shortZh : meta.titleZh;
}
function getCalendarParts(epochMs, timeZone) {
  const date = new Date(epochMs);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      }).formatToParts(date);
      const map = /* @__PURE__ */ new Map();
      for (const p of parts) {
        if (p.type !== "literal") {
          map.set(p.type, Number.parseInt(p.value, 10));
        }
      }
      const year = map.get("year");
      const month = map.get("month");
      const day = map.get("day");
      const rawHour = map.get("hour");
      const minute = map.get("minute");
      if (year !== void 0 && month !== void 0 && day !== void 0 && rawHour !== void 0 && minute !== void 0) {
        return { year, month, day, hour: rawHour === 24 ? 0 : rawHour, minute };
      }
    } catch {
    }
  }
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes()
  };
}
function pad2(value) {
  return String(value).padStart(2, "0");
}
function formatExactResetTime(resetAtMs, nowMs, locale, timeZone) {
  if (resetAtMs === null || !Number.isFinite(resetAtMs) || !Number.isFinite(nowMs)) {
    return "";
  }
  const target = getCalendarParts(resetAtMs, timeZone);
  const current = getCalendarParts(nowMs, timeZone);
  if (!target || !current) {
    return "";
  }
  const targetDayUtc = Date.UTC(target.year, target.month - 1, target.day);
  const currentDayUtc = Date.UTC(current.year, current.month - 1, current.day);
  const dayDiff = Math.round((targetDayUtc - currentDayUtc) / DAY_MS);
  const clock = `${pad2(target.hour)}:${pad2(target.minute)}`;
  if (locale === "en") {
    if (dayDiff === 0) return `Today ${clock}`;
    if (dayDiff === 1) return `Tomorrow ${clock}`;
    const monthLabel = EN_MONTH_SHORT[target.month - 1] ?? String(target.month);
    return `${monthLabel} ${target.day} ${clock}`;
  }
  if (dayDiff === 0) return `\u4ECA\u65E5 ${clock}`;
  if (dayDiff === 1) return `\u6B21\u65E5 ${clock}`;
  return `${target.month}\u6708${target.day}\u65E5 ${clock}`;
}
function formatDualResetTime2(resetAtMs, nowMs, locale, timeZone) {
  const isEn = locale === "en";
  if (resetAtMs === null || !Number.isFinite(resetAtMs)) {
    const label = isEn ? "Untouched (full)" : "\u6EE1\u989D\u672A\u4F7F\u7528";
    return {
      countdown: label,
      exact: "",
      combined: label,
      elapsed: false,
      untouched: true
    };
  }
  const exact = formatExactResetTime(resetAtMs, nowMs, locale, timeZone);
  const diffMs = resetAtMs - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) {
    const countdown2 = isEn ? "Reset due" : "\u5DF2\u5230\u91CD\u7F6E\u70B9";
    return {
      countdown: countdown2,
      exact,
      combined: exact ? isEn ? `${countdown2} (${exact})` : `${countdown2}\uFF08${exact}\uFF09` : countdown2,
      elapsed: true,
      untouched: false
    };
  }
  const totalMin = Math.max(1, Math.ceil(diffMs / 6e4));
  let countdown;
  if (totalMin < 60) {
    countdown = isEn ? `Resets in ${totalMin}m` : `${totalMin}\u5206\u949F\u540E\u91CD\u7F6E`;
  } else if (totalMin < 24 * 60) {
    const hours = Math.floor(totalMin / 60);
    const mins = totalMin % 60;
    if (isEn) {
      countdown = mins > 0 ? `Resets in ${hours}h ${mins}m` : `Resets in ${hours}h`;
    } else {
      countdown = mins > 0 ? `${hours}\u5C0F\u65F6 ${mins}\u5206\u540E\u91CD\u7F6E` : `${hours}\u5C0F\u65F6\u540E\u91CD\u7F6E`;
    }
  } else {
    const days = Math.floor(totalMin / (24 * 60));
    const hours = Math.floor(totalMin % (24 * 60) / 60);
    if (isEn) {
      countdown = hours > 0 ? `Resets in ${days}d ${hours}h` : `Resets in ${days}d`;
    } else {
      countdown = hours > 0 ? `${days}\u5929 ${hours}\u5C0F\u65F6\u540E\u91CD\u7F6E` : `${days}\u5929\u540E\u91CD\u7F6E`;
    }
  }
  const combined = exact ? isEn ? `${countdown} (${exact})` : `${countdown}\uFF08${exact}\uFF09` : countdown;
  return {
    countdown,
    exact,
    combined,
    elapsed: false,
    untouched: false
  };
}

// ../core/src/pricing-catalog.ts
import fs16 from "node:fs";
import path15 from "node:path";

// ../core/src/win32-fs-safe.ts
import { randomBytes as randomBytes2 } from "node:crypto";
import fs15 from "node:fs";
import fsp2 from "node:fs/promises";
import path14 from "node:path";
var WIN32_FS_RETRY_DELAYS_MS2 = [15, 30, 60, 120];
var TRANSIENT_FS_CODES2 = /* @__PURE__ */ new Set([
  "EPERM",
  "EBUSY",
  "EACCES",
  "ENOTEMPTY",
  "EMFILE"
]);
function isTransientWindowsFsError2(err) {
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = err.code;
  return typeof code === "string" && TRANSIENT_FS_CODES2.has(code);
}
var sharedSleepBuffer2 = new Int32Array(new SharedArrayBuffer(4));
function sleepSync2(ms) {
  if (ms <= 0) {
    return;
  }
  Atomics.wait(sharedSleepBuffer2, 0, 0, ms);
}
function withWindowsFsRetrySync2(operation, delaysMs = WIN32_FS_RETRY_DELAYS_MS2) {
  let lastErr;
  for (let attempt = 0; attempt <= delaysMs.length; attempt++) {
    try {
      return operation();
    } catch (err) {
      lastErr = err;
      if (!isTransientWindowsFsError2(err) || attempt === delaysMs.length) {
        throw err;
      }
      sleepSync2(delaysMs[attempt]);
    }
  }
  throw lastErr;
}
function ensureDirSync2(dirPath) {
  if (fs15.existsSync(dirPath)) {
    return;
  }
  withWindowsFsRetrySync2(() => {
    fs15.mkdirSync(dirPath, { recursive: true });
  });
}
function atomicWriteFileSync2(targetPath, content) {
  const resolvedTarget = path14.resolve(targetPath);
  const parentDir = path14.dirname(resolvedTarget);
  ensureDirSync2(parentDir);
  const randHex = randomBytes2(6).toString("hex");
  const tempPath = path14.join(
    parentDir,
    `.${path14.basename(resolvedTarget)}.tmp-${process.pid}-${randHex}`
  );
  try {
    const fd = withWindowsFsRetrySync2(
      () => fs15.openSync(tempPath, fs15.constants.O_CREAT | fs15.constants.O_EXCL | fs15.constants.O_WRONLY, 384)
    );
    try {
      if (typeof content === "string") {
        fs15.writeFileSync(fd, content, { encoding: "utf8" });
      } else {
        fs15.writeFileSync(fd, content);
      }
      fs15.fsyncSync(fd);
    } finally {
      fs15.closeSync(fd);
    }
    withWindowsFsRetrySync2(() => {
      fs15.renameSync(tempPath, resolvedTarget);
    });
  } catch (err) {
    try {
      if (fs15.existsSync(tempPath)) {
        withWindowsFsRetrySync2(() => fs15.unlinkSync(tempPath));
      }
    } catch {
    }
    throw err;
  }
}
function isPureAscii(str) {
  for (let i = 0; i < str.length; i++) {
    if (str.charCodeAt(i) > 127) {
      return false;
    }
  }
  return true;
}
function resolveSafeNodeExecutable(options) {
  const env = options?.envOverride ?? process.env;
  const currentExec = options?.execPathOverride ?? process.execPath;
  const asciiCandidates = [];
  if (currentExec && /node(?:\.exe)?$/i.test(path14.basename(currentExec)) && !/\.(?:cmd|bat)$/i.test(currentExec) && isPureAscii(currentExec)) {
    asciiCandidates.push(currentExec);
  }
  const progFiles = env.ProgramFiles || "C:\\Program Files";
  asciiCandidates.push(path14.join(progFiles, "nodejs", "node.exe"));
  const progFilesX86 = env["ProgramFiles(x86)"];
  if (progFilesX86) {
    asciiCandidates.push(path14.join(progFilesX86, "nodejs", "node.exe"));
  }
  if (env.PATH) {
    for (const dir of env.PATH.split(path14.delimiter)) {
      const trimmed = dir.trim();
      if (!trimmed) {
        continue;
      }
      const candidate = path14.join(trimmed, process.platform === "win32" ? "node.exe" : "node");
      if (isPureAscii(candidate)) {
        asciiCandidates.push(candidate);
      }
    }
  }
  for (const cand of asciiCandidates) {
    if (!/\.(?:cmd|bat)$/i.test(cand) && fs15.existsSync(cand)) {
      return cand;
    }
  }
  if (currentExec && !/\.(?:cmd|bat)$/i.test(currentExec) && fs15.existsSync(currentExec)) {
    return currentExec;
  }
  return process.platform === "win32" ? "node.exe" : "node";
}

// ../core/src/pricing-catalog.ts
var MAX_SAFE_BIG2 = BigInt(Number.MAX_SAFE_INTEGER);
function classifyModelBucketGroup2(rawModel) {
  const norm = (rawModel ?? "").trim().toLowerCase();
  if (norm.includes("argon")) {
    return "argon";
  }
  if (norm.startsWith("gemini") || norm.includes("orchestrator") || norm.includes("hydrogen") || norm.includes("carbon") || norm.includes("neon") || norm.includes("flash")) {
    return "gemini";
  }
  return "3p";
}
function defaultFiveHourBucketForGroup2(group) {
  switch (group) {
    case "gemini":
      return "gemini-5h";
    case "argon":
      return "argon-5h";
    case "3p":
      return "3p-5h";
  }
}
function defaultWeeklyBucketForGroup2(group) {
  switch (group) {
    case "gemini":
      return "gemini-weekly";
    case "argon":
      return "argon-weekly";
    case "3p":
      return "3p-weekly";
  }
}
function resolveEffectiveContextWindow2(modelId, runtimeObservedMaxTokens) {
  if (typeof runtimeObservedMaxTokens === "number" && Number.isFinite(runtimeObservedMaxTokens) && runtimeObservedMaxTokens >= 1024) {
    const maxTokens2 = Math.trunc(runtimeObservedMaxTokens);
    return {
      maxTokens: maxTokens2,
      source: "runtime",
      bloatThresholdTokens: Math.min(2e5, Math.round(maxTokens2 * 0.75))
    };
  }
  const clean = (modelId ?? "").trim().split("::").at(-1).split("/").at(-1).toLowerCase();
  let maxTokens = 2e5;
  let source = "default";
  if (/^(?:gpt-6|gpt-5\.4|gpt-4\.1|gemini)(?=$|[-_.:])/.test(clean) || clean.includes("gemini")) {
    maxTokens = 1e6;
    source = "model_spec";
  } else if (/^gpt-5(?=$|[-_.:])/.test(clean)) {
    maxTokens = 4e5;
    source = "model_spec";
  } else if (/^(?:o3|o4|claude|glm-5|qwen3|kimi)(?=$|[-_.:])/.test(clean) || clean.includes("claude")) {
    maxTokens = 2e5;
    source = "model_spec";
  } else if (/^(?:gpt-4o|deepseek|glm|qwen\d*|minimax)(?=$|[-_.:])/.test(clean)) {
    maxTokens = 128e3;
    source = "model_spec";
  }
  return {
    maxTokens,
    source,
    bloatThresholdTokens: Math.min(2e5, Math.round(maxTokens * 0.75))
  };
}

// ../core/src/quota-engine.ts
var PPM_SCALE2 = 1e6;
var SEVEN_DAYS_MS2 = 7 * 24 * 60 * 60 * 1e3;
var HARD_LOCK_CLOCK_GRACE_MS2 = 5 * 60 * 1e3;
var QUOTA_TIER_THRESHOLDS2 = Object.freeze({
  L1_MAX_EXCLUSIVE: 50,
  L2_MIN: 50,
  L3_MIN: 70,
  L4_MIN: 85,
  L5_MIN: 95,
  L6_MIN: 100
});
var QUOTA_ALERT_TIERS2 = {
  L1_ABUNDANT: {
    tier: "L1_ABUNDANT",
    levelNum: 1,
    minUsedPct: 0,
    maxUsedPct: 49,
    colorHex: "#10B981",
    bgTint: "rgba(16, 185, 129, 0.14)",
    emoji: "\u{1F7E2}",
    labelZh: "\u5145\u88D5",
    labelEn: "Plenty",
    shortHintZh: "\u989D\u5EA6\u5145\u88D5\uFF0C\u653E\u5FC3\u4F7F\u7528",
    shortHintEn: "Plenty of quota available"
  },
  L2_STEADY: {
    tier: "L2_STEADY",
    levelNum: 2,
    minUsedPct: 50,
    maxUsedPct: 69,
    colorHex: "#0EA5E9",
    bgTint: "rgba(14, 165, 233, 0.14)",
    emoji: "\u{1F535}",
    labelZh: "\u6B63\u5E38",
    labelEn: "Normal",
    shortHintZh: "\u8282\u594F\u6B63\u5E38\uFF0C\u5E73\u7A33\u63A8\u8FDB",
    shortHintEn: "Normal healthy pace"
  },
  L3_NOTICE: {
    tier: "L3_NOTICE",
    levelNum: 3,
    minUsedPct: 70,
    maxUsedPct: 84,
    colorHex: "#EAB308",
    bgTint: "rgba(234, 179, 8, 0.16)",
    emoji: "\u{1F7E1}",
    labelZh: "\u6CE8\u610F",
    labelEn: "Notice",
    shortHintZh: "\u5DF2\u7528\u8FC7\u4E03\u6210\uFF0C\u6CE8\u610F\u957F\u4EFB\u52A1\u4E0E\u5E76\u53D1",
    shortHintEn: "Over 70% used; watch concurrency"
  },
  L4_WARNING: {
    tier: "L4_WARNING",
    levelNum: 4,
    minUsedPct: 85,
    maxUsedPct: 94,
    colorHex: "#F97316",
    bgTint: "rgba(249, 115, 22, 0.16)",
    emoji: "\u{1F7E0}",
    labelZh: "\u9884\u8B66",
    labelEn: "Warning",
    shortHintZh: "\u8FDB\u5165\u9884\u8B66\u533A\uFF0C\u5EFA\u8BAE\u9519\u5CF0\u6216\u7CBE\u7B80\u8C03\u7528",
    shortHintEn: "Approaching limit; pace carefully"
  },
  L5_CRITICAL: {
    tier: "L5_CRITICAL",
    levelNum: 5,
    minUsedPct: 95,
    maxUsedPct: 99,
    colorHex: "#EF4444",
    bgTint: "rgba(239, 68, 68, 0.18)",
    emoji: "\u{1F534}",
    labelZh: "\u5371\u6025",
    labelEn: "Critical",
    shortHintZh: "\u5373\u5C06\u89E6\u9876\uFF01\u53EF\u63D0\u524D\u53D1\u8D77\u4E34\u65F6\u63D0\u989D\u5BA1\u6279",
    shortHintEn: "Critically low! Request temporary override if needed"
  },
  L6_LOCKED: {
    tier: "L6_LOCKED",
    levelNum: 6,
    minUsedPct: 100,
    maxUsedPct: null,
    colorHex: "#BE123C",
    bgTint: "rgba(190, 18, 60, 0.22)",
    emoji: "\u{1F7E3}",
    labelZh: "\u5DF2\u9501\u5B9A",
    labelEn: "Locked",
    shortHintZh: "\u5DF2\u8FBE\u9650\u989D\uFF0C\u53EF\u7533\u8BF7\u5BB6\u5EAD\u6295\u7968\u4E34\u65F6\u63D0\u989D",
    shortHintEn: "Limit reached; request family override vote"
  }
};
var QUOTA_TIER_SPEC2 = Object.freeze({
  version: "0.4.0",
  thresholds: QUOTA_TIER_THRESHOLDS2,
  creditHardLockRemainingPpm: 1e4,
  orderedTiers: Object.freeze([
    QUOTA_ALERT_TIERS2.L1_ABUNDANT,
    QUOTA_ALERT_TIERS2.L2_STEADY,
    QUOTA_ALERT_TIERS2.L3_NOTICE,
    QUOTA_ALERT_TIERS2.L4_WARNING,
    QUOTA_ALERT_TIERS2.L5_CRITICAL,
    QUOTA_ALERT_TIERS2.L6_LOCKED
  ]),
  byId: QUOTA_ALERT_TIERS2
});
function formatQuotaTierLabel(tierId, locale = "zh-CN") {
  const info = QUOTA_ALERT_TIERS2[tierId];
  return locale === "en" ? info.labelEn : info.labelZh;
}
function classifyQuotaAlertTier2(params) {
  const memberUsedPct = typeof params.utilizationPpm === "number" && Number.isFinite(params.utilizationPpm) ? Math.max(0, params.utilizationPpm / 1e4) : 0;
  const poolUsedPct = typeof params.officialRemainingPpm === "number" && Number.isFinite(params.officialRemainingPpm) ? Math.max(0, (PPM_SCALE2 - params.officialRemainingPpm) / 1e4) : 0;
  const effectiveUsedPct = Math.max(memberUsedPct, poolUsedPct);
  const creditHardLockActive = Boolean(params.promptCreditsUnexpectedDrop) || typeof params.officialRemainingPpm === "number" && Number.isFinite(params.officialRemainingPpm) && params.officialRemainingPpm <= 1e4;
  let base;
  if (params.hardLocked || effectiveUsedPct >= QUOTA_TIER_THRESHOLDS2.L6_MIN) {
    base = QUOTA_ALERT_TIERS2.L6_LOCKED;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS2.L5_MIN) {
    base = QUOTA_ALERT_TIERS2.L5_CRITICAL;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS2.L4_MIN) {
    base = QUOTA_ALERT_TIERS2.L4_WARNING;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS2.L3_MIN) {
    base = QUOTA_ALERT_TIERS2.L3_NOTICE;
  } else if (effectiveUsedPct >= QUOTA_TIER_THRESHOLDS2.L2_MIN) {
    base = QUOTA_ALERT_TIERS2.L2_STEADY;
  } else {
    base = QUOTA_ALERT_TIERS2.L1_ABUNDANT;
  }
  return {
    ...base,
    creditHardLockActive
  };
}
function sanitizeBucketId2(rawId) {
  return rawId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "-").slice(0, 48);
}
function normalizeOfficialQuotaBuckets2(raw, nowMs = Date.now()) {
  const groups = raw.response?.groups ?? raw.command?.data?.groups ?? [];
  const results = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const grp of groups) {
    const groupName = grp.groupName ?? grp.group_name ?? "Models";
    const buckets = grp.buckets ?? [];
    for (const b of buckets) {
      const rawId = b.bucketId ?? b.bucket_id ?? "";
      const bucketId = sanitizeBucketId2(rawId);
      if (bucketId.length < 2 || seenIds.has(bucketId) || isFlowBucket2(bucketId)) {
        continue;
      }
      const rawFrac = b.remainingFraction ?? b.remaining_fraction ?? 1;
      const remainingFraction = Math.min(
        1,
        Math.max(0, Number.isFinite(rawFrac) ? rawFrac : 1)
      );
      const remainingPpm = Math.round(remainingFraction * PPM_SCALE2);
      const rawReset = b.resetTime ?? b.reset_time ?? null;
      const parsedMs = typeof rawReset === "string" && rawReset.trim().length > 0 ? Date.parse(rawReset) : Number.NaN;
      const resetAtMs = Number.isFinite(parsedMs) ? parsedMs : null;
      const resetTimeIso = resetAtMs !== null ? new Date(resetAtMs).toISOString() : null;
      const untouched = remainingPpm === PPM_SCALE2 && resetAtMs === null;
      const likelyReset = resetAtMs !== null && resetAtMs <= nowMs;
      const displayName = b.displayName ?? b.display_name ?? bucketId;
      const windowStr = b.window ?? (bucketId.includes("weekly") ? "7d" : "5h");
      seenIds.add(bucketId);
      results.push({
        bucketId,
        displayName,
        groupName,
        window: windowStr,
        remainingFraction,
        remainingPpm,
        resetTimeIso,
        resetAtMs,
        untouched,
        likelyReset
      });
    }
  }
  return results;
}
function computeBindingBucketAndFallbackHint2(buckets, nowMs = Date.now()) {
  const active = buckets.filter(
    (b) => !isFlowBucket2(b.bucketId) && !(b.resetAtMs !== null && b.resetAtMs + HARD_LOCK_CLOCK_GRACE_MS2 < nowMs && b.remainingPpm > 1e4)
  );
  if (active.length === 0) {
    return { bindingBucketId: null, geminiFallbackHint: null };
  }
  const sorted = [...active].sort((a, b) => {
    if (a.remainingPpm !== b.remainingPpm) {
      return a.remainingPpm - b.remainingPpm;
    }
    const aWeekly = a.window === "7d" || a.bucketId.includes("weekly") ? 0 : 1;
    const bWeekly = b.window === "7d" || b.bucketId.includes("weekly") ? 0 : 1;
    return aWeekly - bWeekly;
  });
  const bindingBucketId = sorted[0]?.bucketId ?? null;
  const thirdPartyCandidates = active.filter(
    (b) => b.bucketId.startsWith("3p")
  );
  const geminiCandidates = active.filter(
    (b) => b.bucketId.startsWith("gemini")
  );
  let geminiFallbackHint = null;
  if (thirdPartyCandidates.length > 0 && geminiCandidates.length > 0) {
    const tightest3p = [...thirdPartyCandidates].sort(
      (a, b) => a.remainingPpm - b.remainingPpm
    )[0];
    const tightestGemini = [...geminiCandidates].sort(
      (a, b) => a.remainingPpm - b.remainingPpm
    )[0];
    const tpPct = Number((tightest3p.remainingPpm / 1e4).toFixed(1));
    const gemPct = Number((tightestGemini.remainingPpm / 1e4).toFixed(1));
    if (tpPct < 25 && gemPct >= 60) {
      geminiFallbackHint = {
        recommended: true,
        thirdPartyBucketId: tightest3p.bucketId,
        geminiBucketId: tightestGemini.bucketId,
        thirdPartyRemainingPct: tpPct,
        geminiRemainingPct: gemPct,
        reasonZh: `Claude/GPT \u6C60\uFF08${tightest3p.bucketId}\uFF09\u4EC5\u5269 ${tpPct}%\uFF0C\u800C Gemini \u6C60\u4ECD\u4F59 ${gemPct}%\uFF0C\u53EF\u624B\u52A8\u5207\u81F3 Gemini \u6A21\u578B\u7EE7\u7EED\u5DE5\u4F5C\uFF08\u7EDD\u4E0D\u81EA\u52A8\u964D\u6863\uFF09\u3002`,
        reasonEn: `Claude/GPT pool (${tightest3p.bucketId}) is low at ${tpPct}% while Gemini has ${gemPct}% left\u2014you may switch manually to a Gemini model (never auto-downgraded).`
      };
    }
  }
  return { bindingBucketId, geminiFallbackHint };
}
function computeEffectiveMemberBudget(params) {
  const freezeFloor = params.elasticFreezeFloorPpm ?? 2e5;
  const approvedExtra = Math.max(0, params.approvedExtraPpm ?? 0);
  const localFrozen = params.poolOfficialRemainingPpm !== null && params.poolOfficialRemainingPpm < freezeFloor;
  const elasticFrozen = Boolean(params.serverElasticFrozen) || localFrozen;
  let baseCeiling;
  if (params.allocatedPpm <= 0) {
    baseCeiling = 0;
  } else if (elasticFrozen || params.burstMaxPpm <= params.allocatedPpm) {
    baseCeiling = params.allocatedPpm;
  } else {
    baseCeiling = params.burstMaxPpm;
  }
  const effectiveCeilingPpm = Math.min(2e6, baseCeiling + approvedExtra);
  const remainingMemberPpm = Math.max(0, effectiveCeilingPpm - params.myUsedPpm);
  const utilizationPpm = effectiveCeilingPpm <= 0 ? params.myUsedPpm > 0 ? 2e6 : PPM_SCALE2 : Math.round(params.myUsedPpm * PPM_SCALE2 / effectiveCeilingPpm);
  return {
    elasticFrozen,
    effectiveCeilingPpm,
    remainingMemberPpm,
    utilizationPpm
  };
}
var HEAVY_INTENT_RE = /(?:^|\s)\/(?:swarm|goal)\b/i;
function isWithinQuietHours(quietHours, nowMs) {
  if (!quietHours?.enabled) return false;
  const hour = new Date(nowMs).getHours();
  if (quietHours.startHour === quietHours.endHour) return true;
  if (quietHours.startHour < quietHours.endHour) {
    return hour >= quietHours.startHour && hour < quietHours.endHour;
  }
  return hour >= quietHours.startHour || hour < quietHours.endHour;
}
function selectTargetBucketsForModel(state, modelName) {
  const group = classifyModelBucketGroup2(modelName);
  const preferred5hId = defaultFiveHourBucketForGroup2(group);
  const preferredWeeklyId = defaultWeeklyBucketForGroup2(group);
  const fiveHourBucket = state.buckets.find((b) => b.bucketId === preferred5hId) ?? state.buckets.find(
    (b) => b.bucketId.startsWith(group) && b.window === "5h"
  ) ?? (group === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : void 0);
  const weeklyBucket = state.buckets.find((b) => b.bucketId === preferredWeeklyId) ?? state.buckets.find(
    (b) => b.bucketId.startsWith(group) && (b.window === "7d" || b.bucketId.includes("weekly"))
  ) ?? (group === "argon" ? state.buckets.find((b) => b.bucketId === "3p-weekly") : void 0);
  const targetBucketId = fiveHourBucket?.bucketId ?? preferred5hId;
  const weeklyBucketId = weeklyBucket?.bucketId ?? preferredWeeklyId;
  const fiveHourMemberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === targetBucketId
  );
  const weeklyMemberBudget = state.myBucketBudgets.find(
    (mb) => mb.bucketId === weeklyBucketId
  );
  return {
    fiveHourBucket,
    weeklyBucket,
    fiveHourMemberBudget,
    weeklyMemberBudget,
    targetBucketId,
    weeklyBucketId
  };
}
function isBucketStillEnforceable(bucket, snapshotUpdatedAtMs, nowMs) {
  if (!bucket) return false;
  if (bucket.resetAtMs === null) return true;
  if (bucket.resetAtMs > nowMs) return true;
  if (bucket.remainingPpm <= 1e4) {
    const rpcConfirmedAfterReset = snapshotUpdatedAtMs > bucket.resetAtMs + 1e4;
    const pastGrace = nowMs - bucket.resetAtMs > HARD_LOCK_CLOCK_GRACE_MS2;
    return !(rpcConfirmedAfterReset && pastGrace);
  }
  return false;
}
function evaluateTurnGuardrail(params) {
  const { state, invocationNum } = params;
  const nowMs = params.nowMs ?? Date.now();
  const snapshotQuotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  if (state.mode === "personal_bypass") {
    return {
      action: "allow_silent_bypass",
      reasonCode: "PERSONAL_BYPASS",
      alertTier: { ...QUOTA_ALERT_TIERS2.L1_ABUNDANT, creditHardLockActive: false },
      targetBucketId: "none",
      bindingBucketId: "none",
      creditHardLockActive: false,
      utilizationPpm: 0,
      officialRemainingPpm: null,
      resetAtMs: null,
      peerCollisionLeases: [],
      contextBloatWarning: false,
      geminiFallbackHint: null,
      shouldInjectEconomySteering: false,
      userMessage: null
    };
  }
  const {
    fiveHourBucket,
    weeklyBucket,
    fiveHourMemberBudget,
    weeklyMemberBudget,
    targetBucketId,
    weeklyBucketId
  } = selectTargetBucketsForModel(state, params.modelName);
  const locale = state.locale === "en" ? "en" : "zh-CN";
  const isEn = locale === "en";
  const activeFiveHour = isBucketStillEnforceable(
    fiveHourBucket,
    snapshotQuotaTs,
    nowMs
  ) ? fiveHourBucket : void 0;
  const activeWeekly = isBucketStillEnforceable(
    weeklyBucket,
    snapshotQuotaTs,
    nowMs
  ) ? weeklyBucket : void 0;
  const { geminiFallbackHint } = computeBindingBucketAndFallbackHint2(
    state.buckets,
    nowMs
  );
  const peerCollisionLeases = state.peerActiveLeases.filter(
    (l) => !l.isOwnOtherDevice && (l.bucketId === targetBucketId || l.bucketId === weeklyBucketId) && l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal")
  );
  const ctxWindow = resolveEffectiveContextWindow2(params.modelName);
  const contextBloatWarning = (state.activeLocalContextTokens ?? 0) > ctxWindow.bloatThresholdTokens && (state.activeLocalCacheHitRatio ?? 1) < 0.5;
  const shouldInjectEconomySteering = false;
  if (state.mode === "restricted_family") {
    return {
      action: "block_terminate",
      reasonCode: "RESTRICTED_ZERO_QUOTA_ACCOUNT",
      alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: false },
      targetBucketId,
      bindingBucketId: targetBucketId,
      creditHardLockActive: false,
      utilizationPpm: PPM_SCALE2,
      officialRemainingPpm: activeFiveHour?.remainingPpm ?? null,
      resetAtMs: activeFiveHour?.resetAtMs ?? fiveHourMemberBudget?.windowResetAtMs ?? null,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? "\u{1F7E3} [Family Quota Guard \xB7 0-Token Block] This shared family account does not have Antigravity access enabled (0 PPM). Use the compliant switch guide in the side panel to switch to your personal account (instant zero-network bypass), or ask your family owner to enable access." : "\u{1F7E3} [\u5BB6\u5EAD\u914D\u989D\u62A4\u680F \xB7 0-Token \u5B89\u5168\u62E6\u622A] \u5F53\u524D\u767B\u5F55\u7684\u5BB6\u5EAD\u7EC4\u8D26\u53F7\u672A\u5F00\u901A Antigravity \u5171\u4EAB\u4F7F\u7528\u6743\u9650\uFF080 PPM\uFF09\u3002\u8BF7\u5728\u53F3\u4FA7\u300C\u5BB6\u5EAD\u914D\u989D\u300D\u9762\u677F\u4F7F\u7528\u5408\u89C4\u5207\u53F7\u5411\u5BFC\u5207\u6362\u81F3\u60A8\u7684\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF08\u5207\u6362\u540E 0 \u79D2\u8FDB\u5165\u7269\u7406\u65AD\u8FDE\u76F4\u901A\u6A21\u5F0F\uFF09\uFF0C\u6216\u8054\u7CFB\u5BB6\u5EAD\u4E3B\u53F7\u5F00\u901A\u6743\u9650\u3002"
    };
  }
  if (state.zeroCreditBurnEnabled && state.promptCreditsUnexpectedDrop) {
    const label = formatBucketTitle2(targetBucketId, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: true },
      targetBucketId,
      bindingBucketId: targetBucketId,
      creditHardLockActive: true,
      utilizationPpm: PPM_SCALE2,
      officialRemainingPpm: activeFiveHour?.remainingPpm ?? null,
      resetAtMs: activeFiveHour?.resetAtMs ?? activeWeekly?.resetAtMs ?? null,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Paid Prompt Credits Drop Lock \xB7 0-Token Block] Detected an unexpected drop in shared Prompt Credits while using ${label}. Protection hard lock engaged immediately\u2014verify AI Credit Overages is set to 'Never' before resuming.` : `\u{1F7E3} [\u4ED8\u8D39 AI Credits \u975E\u9884\u671F\u6263\u51CF\u786C\u9501 \xB7 0-Token \u62E6\u622A] \u68C0\u6D4B\u5230\u5171\u4EAB Prompt Credits \u4F59\u989D\u53D1\u751F\u975E\u9884\u671F\u4E0B\u8DCC\uFF08${label}\uFF09\uFF01\u5DF2\u7ACB\u5373\u89E6\u53D1\u6700\u9AD8\u4F18\u786C\u9501\u9632\u6B62\u7EE7\u7EED\u6263\u8D39\uFF0C\u8BF7\u68C0\u67E5 Antigravity \u7684 AI Credit Overages \u662F\u5426\u8BBE\u4E3A Never \u540E\u518D\u6062\u590D\u3002`
    };
  }
  const fiveHourExhausted = activeFiveHour !== void 0 && activeFiveHour.remainingPpm <= 1e4;
  const weeklyExhausted = activeWeekly !== void 0 && activeWeekly.remainingPpm <= 1e4;
  if (state.zeroCreditBurnEnabled && (fiveHourExhausted || weeklyExhausted)) {
    const exhaustedBucket = weeklyExhausted ? activeWeekly : activeFiveHour;
    const exhaustedId = exhaustedBucket.bucketId;
    const exhaustedLabel = formatBucketTitle2(exhaustedId, locale, "full");
    return {
      action: "block_terminate",
      reasonCode: "ZERO_CREDIT_BURN_HARD_LOCK",
      alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: true },
      targetBucketId: exhaustedId,
      bindingBucketId: exhaustedId,
      creditHardLockActive: true,
      utilizationPpm: PPM_SCALE2,
      officialRemainingPpm: exhaustedBucket.remainingPpm,
      resetAtMs: exhaustedBucket.resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Antigravity Free-Pool Guard \xB7 0-Token Block] ${exhaustedLabel} has less than 1% remaining. Protection lock is engaged to prevent unintended extra credit burn. Wait for automatic reset or request a temporary override vote in the side panel.` : `\u{1F7E3} [Antigravity \u514D\u8D39\u6C60\u89C1\u5E95\u4FDD\u62A4 \xB7 0-Token \u62E6\u622A] \u68C0\u6D4B\u5230 Antigravity \u914D\u989D\u6C60\uFF08${exhaustedLabel}\uFF09\u5269\u4F59\u4E0D\u8DB3 1%\uFF0C\u5DF2\u89E6\u53D1\u4FDD\u62A4\u9501\u9632\u6B62\u4EA7\u751F\u989D\u5916\u8D85\u989D\u6263\u8D39\uFF01\u8BF7\u7B49\u5F85\u7A97\u53E3\u81EA\u52A8\u91CD\u7F6E\uFF0C\u6216\u5728\u53F3\u4FA7\u9762\u677F\u53D1\u8D77\u672C\u5468\u671F\u4E34\u65F6\u63D0\u989D\u6295\u7968\u3002`
    };
  }
  const inFlightReserve = Math.max(0, state.inFlightReservedPpm ?? 0);
  const fiveHourOfficialUtil = activeFiveHour !== void 0 ? PPM_SCALE2 - activeFiveHour.remainingPpm : 0;
  const weeklyOfficialUtil = activeWeekly !== void 0 ? PPM_SCALE2 - activeWeekly.remainingPpm : 0;
  let fiveHourUtil = fiveHourOfficialUtil;
  let weeklyUtil = weeklyOfficialUtil;
  let fiveHourHardBlock = true;
  let weeklyHardBlock = true;
  if (fiveHourMemberBudget && fiveHourMemberBudget.windowResetAtMs > nowMs) {
    const eff5h = computeEffectiveMemberBudget({
      allocatedPpm: fiveHourMemberBudget.allocatedPpm,
      burstMaxPpm: fiveHourMemberBudget.burstMaxPpm,
      approvedExtraPpm: fiveHourMemberBudget.approvedExtraPpm,
      myUsedPpm: fiveHourMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm: fiveHourMemberBudget.poolOfficialRemainingPpm ?? activeFiveHour?.remainingPpm ?? null,
      elasticFreezeFloorPpm: fiveHourMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: fiveHourMemberBudget.elasticFrozen
    });
    fiveHourUtil = Math.max(fiveHourUtil, eff5h.utilizationPpm);
    fiveHourHardBlock = fiveHourMemberBudget.hardBlockEnabled;
  }
  if (weeklyMemberBudget && weeklyMemberBudget.windowResetAtMs > nowMs) {
    const effWk = computeEffectiveMemberBudget({
      allocatedPpm: weeklyMemberBudget.allocatedPpm,
      burstMaxPpm: weeklyMemberBudget.burstMaxPpm,
      approvedExtraPpm: weeklyMemberBudget.approvedExtraPpm,
      myUsedPpm: weeklyMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm: weeklyMemberBudget.poolOfficialRemainingPpm ?? activeWeekly?.remainingPpm ?? null,
      elasticFreezeFloorPpm: weeklyMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: weeklyMemberBudget.elasticFrozen
    });
    weeklyUtil = Math.max(weeklyUtil, effWk.utilizationPpm);
    weeklyHardBlock = weeklyMemberBudget.hardBlockEnabled;
  }
  const weeklyIsBinding = weeklyUtil > fiveHourUtil && (activeWeekly !== void 0 || weeklyMemberBudget !== void 0);
  const bindingBucketId = weeklyIsBinding ? weeklyBucketId : targetBucketId;
  const bindingLabel = formatBucketTitle2(bindingBucketId, locale, "full");
  const officialRemainingPpm = weeklyIsBinding ? activeWeekly?.remainingPpm ?? activeFiveHour?.remainingPpm ?? null : activeFiveHour?.remainingPpm ?? activeWeekly?.remainingPpm ?? null;
  const resetAtMs = weeklyIsBinding ? activeWeekly?.resetAtMs ?? weeklyMemberBudget?.windowResetAtMs ?? activeFiveHour?.resetAtMs ?? null : activeFiveHour?.resetAtMs ?? fiveHourMemberBudget?.windowResetAtMs ?? activeWeekly?.resetAtMs ?? null;
  const utilizationPpm = Math.min(
    2e6,
    Math.max(fiveHourUtil, weeklyUtil) + inFlightReserve
  );
  const hardBlockEnabled = weeklyIsBinding ? weeklyHardBlock : fiveHourHardBlock;
  const alertTier = classifyQuotaAlertTier2({
    utilizationPpm,
    officialRemainingPpm,
    hardLocked: hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm,
    promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop
  });
  if (invocationNum === 0 && isWithinQuietHours(state.quietHours, nowMs) && state.quietHours && utilizationPpm >= state.quietHours.maxUtilizationPpm) {
    const capPct = (state.quietHours.maxUtilizationPpm / 1e4).toFixed(0);
    return {
      action: "block_terminate",
      reasonCode: "QUIET_HOURS_CAP_REACHED",
      alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Quiet-Hours Budget Cap \xB7 0-Token Block] ${bindingLabel} reached the configured quiet-hours limit (${capPct}%). Adjust quiet hours in settings or resume during normal hours.` : `\u{1F7E3} [\u591C\u95F4\u9759\u9ED8\u914D\u989D\u5E3D \xB7 0-Token \u62E6\u622A] \u5F53\u524D ${bindingLabel} \u5DF2\u89E6\u8FBE\u5DF2\u914D\u7F6E\u7684\u591C\u95F4\u9759\u9ED8\u9884\u7B97\u4E0A\u9650\uFF08${capPct}%\uFF09\uFF0C\u907F\u514D\u65E0\u4EBA\u503C\u5B88\u4EFB\u52A1\u8017\u5C3D\u5171\u4EAB\u6C60\u3002\u53EF\u5728\u9762\u677F\u8C03\u6574\u591C\u95F4\u914D\u989D\u5E3D\u6216\u7B49\u5F85\u767D\u5929\u6062\u590D\u3002`
    };
  }
  const isHeavyIntent = invocationNum === 0 && typeof params.lastUserInput === "string" && HEAVY_INTENT_RE.test(params.lastUserInput);
  const effectiveRemainingPpm = Math.max(0, PPM_SCALE2 - utilizationPpm);
  if (isHeavyIntent && effectiveRemainingPpm < state.swarmPreflightMinRemainingPpm) {
    const pctLeft = (effectiveRemainingPpm / 1e4).toFixed(1);
    return {
      action: "block_terminate",
      reasonCode: "HEAVY_TASK_LOW_QUOTA_PREFLIGHT",
      alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E3} [Heavy-Task Preflight Alert \xB7 0-Token Block] ${bindingLabel} has only ${pctLeft}% remaining (below the ${(state.swarmPreflightMinRemainingPpm / 1e4).toFixed(0)}% safety floor for /swarm or /goal). Request a temporary family override vote or wait for the window reset.` : `\u{1F7E3} [\u957F\u4EFB\u52A1\u542F\u52A8\u524D\u914D\u989D\u8B66\u9192 \xB7 0-Token \u62E6\u622A] \u5F53\u524D ${bindingLabel} \u53EF\u7528\u9650\u989D\u4EC5\u5269 ${pctLeft}%\uFF08\u4F4E\u4E8E\u957F\u4EFB\u52A1\u5B89\u5168\u6C34\u4F4D ${(state.swarmPreflightMinRemainingPpm / 1e4).toFixed(0)}%\uFF09\uFF0C\u6B64\u65F6\u542F\u52A8 /swarm \u6216 /goal \u6781\u6613\u4E2D\u9014\u8D85\u989D\u3002\u8BF7\u53D1\u8D77\u5BB6\u5EAD\u6295\u7968\u7533\u8BF7\u672C\u5468\u671F\u4E34\u65F6\u63D0\u989D\uFF0C\u6216\u7B49\u5F85\u7A97\u53E3\u91CD\u7F6E\u3002`
    };
  }
  if (hardBlockEnabled && utilizationPpm >= state.hardBlock100Ppm) {
    if (invocationNum === 0) {
      return {
        action: "block_terminate",
        reasonCode: "BUDGET_100_TURN_START",
        alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
        targetBucketId: bindingBucketId,
        bindingBucketId,
        creditHardLockActive: alertTier.creditHardLockActive,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        geminiFallbackHint,
        shouldInjectEconomySteering: false,
        userMessage: isEn ? `\u{1F7E3} [Family Quota Locked \xB7 0-Token Block] Your allocation for ${bindingLabel} has reached 100%. Options to continue: (1) request a single-window temporary override vote (>50% approval unlocks immediately); (2) switch cleanly to a personal non-family account (instant bypass); (3) wait for the window to reset.` : `\u{1F7E3} [\u5BB6\u5EAD\u914D\u989D\u5DF2\u9501\u5B9A \xB7 0-Token \u62E6\u622A] \u5F53\u524D ${bindingLabel} \u7684\u4E2A\u4EBA\u9650\u989D\u5DF2\u8FBE 100%\u3002\u60A8\u53EF\u901A\u8FC7\u4EE5\u4E0B\u51FA\u8DEF\u7ACB\u5373\u6062\u590D\uFF1A\u2460 \u4E00\u952E\u53D1\u8D77\u300C\u5355\u7A97\u53E3\u4E34\u65F6\u63D0\u989D\u7533\u8BF7\u300D\uFF08\u8D85\u8FC7\u534A\u6570\u6709\u6743\u9650\u5BB6\u5EAD\u6210\u5458\u540C\u610F\u5373\u79D2\u7EA7\u5F00\u653E\u9650\u989D\uFF09\uFF1B\u2461 \u5408\u89C4\u5207\u6362\u81F3\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF080 \u79D2\u76F4\u901A\uFF09\uFF1B\u2462 \u7B49\u5F85\u672C\u7A97\u53E3\u81EA\u52A8\u91CD\u7F6E\u3002`
      };
    }
    if (utilizationPpm >= state.runawayLoopHardCapPpm) {
      return {
        action: "block_terminate",
        reasonCode: "RUNAWAY_LOOP_HARD_FUSE",
        alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
        targetBucketId: bindingBucketId,
        bindingBucketId,
        creditHardLockActive: alertTier.creditHardLockActive,
        utilizationPpm,
        officialRemainingPpm,
        resetAtMs,
        peerCollisionLeases,
        contextBloatWarning,
        geminiFallbackHint,
        shouldInjectEconomySteering: false,
        userMessage: isEn ? `\u{1F7E3} [Runaway Loop Hard Fuse Triggered] The unattended loop exceeded the hard buffer cap for ${bindingLabel} (${(utilizationPpm / 1e4).toFixed(1)}%). Stopped safely to protect the shared pool; code and conversation progress are preserved.` : `\u{1F7E3} [\u957F\u5FAA\u73AF\u786C\u7F13\u51B2\u4FDD\u9669\u4E1D\u89E6\u53D1] \u5F53\u524D\u65E0\u4EBA\u503C\u5B88\u5FAA\u73AF\u5DF2\u8D85\u51FA ${bindingLabel} \u786C\u7F13\u51B2\u4E0A\u9650 (${(utilizationPpm / 1e4).toFixed(1)}%)\uFF0C\u5DF2\u5B89\u5168\u505C\u673A\u4FDD\u62A4\u5BB6\u5EAD\u5171\u4EAB\u6C60\u3002\u5F53\u524D\u4EE3\u7801\u4E0E\u4F1A\u8BDD\u8FDB\u5EA6\u5DF2\u5B8C\u6574\u4FDD\u5B58\u3002`
      };
    }
    return {
      action: "allow_mid_turn_finish",
      reasonCode: "BUDGET_100_TURN_START",
      alertTier: { ...QUOTA_ALERT_TIERS2.L6_LOCKED, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: null
    };
  }
  if (alertTier.tier === "L5_CRITICAL" || utilizationPpm >= state.sprintWarn95Ppm) {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    const fallbackNote = geminiFallbackHint ? isEn ? ` ${geminiFallbackHint.reasonEn}` : ` ${geminiFallbackHint.reasonZh}` : "";
    return {
      action: "warn_95_sprint",
      reasonCode: "BUDGET_95_SPRINT",
      alertTier: { ...QUOTA_ALERT_TIERS2.L5_CRITICAL, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F534} **[L5 Critical \xB7 ${bindingLabel} ${usedPct}% used]**: Antigravity quota for this window is nearly exhausted. Request a temporary override vote in the panel or coordinate in family chat before launching heavy work.${fallbackNote}` : `\u{1F534} **[L5 \u5371\u6025\u8B66\u9192 \xB7 ${bindingLabel} \u5DF2\u7528 ${usedPct}%]**\uFF1AAntigravity \u672C\u7A97\u53E3\u9650\u989D\u5373\u5C06\u89E6\u9876\uFF01\u5982\u9700\u7EE7\u7EED\u5927\u4EFB\u52A1\uFF0C\u5EFA\u8BAE\u63D0\u524D\u5728\u5BB6\u5EAD\u914D\u989D\u9762\u677F\u53D1\u8D77\u300C\u4E34\u65F6\u63D0\u989D\u6295\u7968\u300D\u6216\u5728\u5BB6\u5EAD\u7FA4\u804A\u534F\u5546\u9519\u5CF0\u3002${fallbackNote}`
    };
  }
  if (alertTier.tier === "L4_WARNING" || utilizationPpm >= state.softWarn80Ppm) {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    const bloatTip = contextBloatWarning ? isEn ? ` (Local telemetry detected >${Math.round(ctxWindow.bloatThresholdTokens / 1e3)}k step context with low cache hit ratio; consider \`/compact\`.)` : `\uFF08\u672C\u5730\u68C0\u6D4B\u5230\u5F53\u524D\u4F1A\u8BDD\u5355\u6B65\u4E0A\u4E0B\u6587\u8D85\u8FC7 ${Math.round(ctxWindow.bloatThresholdTokens / 1e3)}k \u4E14\u7F13\u5B58\u547D\u4E2D\u504F\u4F4E\uFF0C\u53EF\u8003\u8651 \`/compact\`\uFF09` : "";
    const fallbackNote = geminiFallbackHint ? isEn ? ` ${geminiFallbackHint.reasonEn}` : ` ${geminiFallbackHint.reasonZh}` : "";
    return {
      action: "warn_80_advisory",
      reasonCode: "BUDGET_80_ADVISORY",
      alertTier: { ...QUOTA_ALERT_TIERS2.L4_WARNING, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E0} **[L4 Warning \xB7 ${bindingLabel} ${usedPct}% used]**: Entering Antigravity warning band; pace concurrency and long loops carefully.${bloatTip}${fallbackNote}` : `\u{1F7E0} **[L4 \u9884\u8B66\u63D0\u9192 \xB7 ${bindingLabel} \u5DF2\u7528 ${usedPct}%]**\uFF1A\u5DF2\u8FDB\u5165 Antigravity \u914D\u989D\u9884\u8B66\u533A\u95F4\uFF0C\u8BF7\u6CE8\u610F\u63A7\u5236\u5E76\u53D1\u4E0E\u957F\u5FAA\u73AF\u8282\u594F\u3002${bloatTip}${fallbackNote}`
    };
  }
  if (alertTier.tier === "L3_NOTICE") {
    const usedPct = (utilizationPpm / 1e4).toFixed(1);
    return {
      action: "warn_l3_notice",
      reasonCode: "BUDGET_L3_NOTICE",
      alertTier: { ...QUOTA_ALERT_TIERS2.L3_NOTICE, creditHardLockActive: alertTier.creditHardLockActive },
      targetBucketId: bindingBucketId,
      bindingBucketId,
      creditHardLockActive: alertTier.creditHardLockActive,
      utilizationPpm,
      officialRemainingPpm,
      resetAtMs,
      peerCollisionLeases,
      contextBloatWarning,
      geminiFallbackHint,
      shouldInjectEconomySteering: false,
      userMessage: isEn ? `\u{1F7E1} **[L3 Notice \xB7 ${bindingLabel} ${usedPct}% used]**: Over 70% used for this Antigravity window. Watch live status indicators in the composer.` : `\u{1F7E1} **[L3 \u6CE8\u610F\u63D0\u9192 \xB7 ${bindingLabel} \u5DF2\u7528 ${usedPct}%]**\uFF1AAntigravity \u672C\u7A97\u53E3\u914D\u989D\u5DF2\u7528\u8FC7\u4E03\u6210\uFF0C\u53EF\u968F\u65F6\u5728\u8F93\u5165\u6846\u67E5\u770B\u5B9E\u65F6\u8272\u6807\u6C34\u4F4D\u3002`
    };
  }
  return {
    action: "allow",
    reasonCode: "OK",
    alertTier,
    targetBucketId: bindingBucketId,
    bindingBucketId,
    creditHardLockActive: alertTier.creditHardLockActive,
    utilizationPpm,
    officialRemainingPpm,
    resetAtMs,
    peerCollisionLeases,
    contextBloatWarning,
    geminiFallbackHint,
    shouldInjectEconomySteering: false,
    userMessage: null
  };
}

// src/hook-runner.ts
import { spawn as spawn2 } from "node:child_process";
import { randomUUID as randomUUID3 } from "node:crypto";
import fs17 from "node:fs";
import fsp3 from "node:fs/promises";
import os8 from "node:os";
import path16 from "node:path";
import { fileURLToPath } from "node:url";
var HOOK_INTERNAL_TIMEOUT_MS = 280;
var SIDECAR_HEARTBEAT_STALE_MS = 9e4;
var LEASE_RENEW_INTERVAL_MS = 5e4;
var LEASE_MAX_TTL_MS = 18e4;
var MAX_STATE_FILE_BYTES = 128 * 1024;
var MAX_HEARTBEAT_FILE_BYTES = 8 * 1024;
var MAX_STDIN_BYTES = 256 * 1024;
var SESSION_WARMUP_STALE_MS = 6e4;
var POST_INVOCATION_REFRESH_STALE_MS = 3e4;
var RUNAWAY_LOOP_MIN_INVOCATIONS = 10;
var HEAVY_INTENT_RE2 = /(?:^|\s)\/(?:swarm|goal)\b/i;
var SWARM_INTENT_RE = /(?:^|\s)\/swarm\b/i;
var IMMEDIATE_HARD_BLOCK_REASONS = /* @__PURE__ */ new Set([
  "ZERO_CREDIT_BURN_HARD_LOCK",
  "PROMPT_CREDITS_DROP_LOCK",
  "RESTRICTED_ZERO_QUOTA_ACCOUNT"
]);
var lastHeartbeatWriteMemo = /* @__PURE__ */ new Map();
function defaultPassThroughOutput(eventName) {
  const normalized = typeof eventName === "string" ? eventName.trim() : "";
  if (normalized === "PreToolUse" || normalized === "Stop") {
    return { decision: "allow" };
  }
  return {};
}
function resolveHookPluginDataDir(env = process.env) {
  const candidates = [env.PLUGIN_DATA, env.AGY_FC_PLUGIN_DATA];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  const home = (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim().length > 0 ? env.USERPROFILE.trim() : "") || os8.homedir();
  return path16.join(home, ".gemini", "antigravity", "plugin_data", "agy-family-control");
}
function resolveHookPluginRootDir(env = process.env) {
  const candidates = [env.PLUGIN_ROOT, env.AGY_FC_PLUGIN_ROOT];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  return process.cwd();
}
function resolveAppStoragePath(env) {
  const home = (typeof env.USERPROFILE === "string" && env.USERPROFILE.trim().length > 0 ? env.USERPROFILE.trim() : "") || os8.homedir();
  const appData = (typeof env.APPDATA === "string" && env.APPDATA.trim().length > 0 ? env.APPDATA.trim() : "") || path16.join(home, "AppData", "Roaming");
  return path16.join(appData, "Antigravity", "app_storage.json");
}
function hasAppStorageChangedSinceSnapshot(state, nowMs, env) {
  try {
    const storagePath = resolveAppStoragePath(env);
    const st = fs17.statSync(storagePath);
    if (!st.isFile()) {
      return false;
    }
    const stateTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
    return st.mtimeMs > stateTs && st.mtimeMs <= nowMs + 6e4;
  } catch {
    return false;
  }
}
function isSidecarHeartbeatFresh(pluginDataDir, nowMs = Date.now()) {
  try {
    const hbPath = path16.join(pluginDataDir, "sidecar-heartbeat.json");
    if (!fs17.existsSync(hbPath)) {
      return false;
    }
    const st = fs17.statSync(hbPath);
    if (!st.isFile() || st.size > MAX_HEARTBEAT_FILE_BYTES) {
      return false;
    }
    const parsed = JSON.parse(fs17.readFileSync(hbPath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return false;
    }
    const rawTs = typeof parsed.heartbeatMs === "number" ? parsed.heartbeatMs : typeof parsed.heartbeatAtMs === "number" ? parsed.heartbeatAtMs : typeof parsed.updatedAtMs === "number" ? parsed.updatedAtMs : null;
    if (rawTs === null || !Number.isFinite(rawTs)) {
      return false;
    }
    return nowMs - rawTs < SIDECAR_HEARTBEAT_STALE_MS && rawTs <= nowMs + 6e4;
  } catch {
    return false;
  }
}
function recordHookHeartbeatBestEffort(pluginDataDir, eventName, nowMs) {
  if (!eventName) {
    return;
  }
  const memoKey = `${pluginDataDir}::${eventName}`;
  const wallNow = Date.now();
  const prev = lastHeartbeatWriteMemo.get(memoKey);
  if (prev && wallNow - prev.wallMs < 5e3 && prev.lastTriggeredAtMs === nowMs && prev.eventName === eventName) {
    return;
  }
  try {
    if (!fs17.existsSync(pluginDataDir)) {
      return;
    }
    const record = {
      version: "0.4.0",
      lastTriggeredAtMs: nowMs,
      lastEvent: eventName,
      pid: process.pid
    };
    atomicWriteFileSync2(path16.join(pluginDataDir, "hook-heartbeat.json"), JSON.stringify(record));
    lastHeartbeatWriteMemo.set(memoKey, {
      wallMs: wallNow,
      lastTriggeredAtMs: nowMs,
      eventName
    });
  } catch {
  }
}
function resolveActiveLeaseFilePath(pluginDataDir) {
  return path16.join(pluginDataDir, "active-lease-state.json");
}
function readLocalActiveLease(pluginDataDir, nowMs, includeExpired = false) {
  try {
    const filePath = resolveActiveLeaseFilePath(pluginDataDir);
    if (!fs17.existsSync(filePath)) {
      return null;
    }
    const st = fs17.statSync(filePath);
    if (!st.isFile() || st.size > MAX_HEARTBEAT_FILE_BYTES) {
      return null;
    }
    const parsed = JSON.parse(fs17.readFileSync(filePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    if (typeof parsed.leaseId !== "string" || typeof parsed.bucketId !== "string" || typeof parsed.lastRenewedAtMs !== "number" || !Number.isFinite(parsed.lastRenewedAtMs)) {
      return null;
    }
    if (!includeExpired && nowMs - parsed.lastRenewedAtMs > LEASE_MAX_TTL_MS) {
      return null;
    }
    const workloadKind = parsed.workloadKind === "heavy_goal" ? "heavy_goal" : "heavy_swarm";
    return {
      leaseId: parsed.leaseId,
      conversationId: typeof parsed.conversationId === "string" ? parsed.conversationId : "",
      bucketId: parsed.bucketId,
      workloadKind,
      acquiredAtMs: typeof parsed.acquiredAtMs === "number" && Number.isFinite(parsed.acquiredAtMs) ? parsed.acquiredAtMs : parsed.lastRenewedAtMs,
      lastRenewedAtMs: parsed.lastRenewedAtMs,
      activeWorkers: typeof parsed.activeWorkers === "number" && Number.isFinite(parsed.activeWorkers) ? Math.max(0, Math.floor(parsed.activeWorkers)) : 1
    };
  } catch {
    return null;
  }
}
function writeLocalActiveLease(pluginDataDir, lease) {
  try {
    if (!fs17.existsSync(pluginDataDir)) {
      return;
    }
    atomicWriteFileSync2(resolveActiveLeaseFilePath(pluginDataDir), JSON.stringify(lease));
  } catch {
  }
}
function clearLocalActiveLease(pluginDataDir) {
  try {
    const filePath = resolveActiveLeaseFilePath(pluginDataDir);
    if (fs17.existsSync(filePath)) {
      fs17.unlinkSync(filePath);
    }
  } catch {
  }
}
function supportsUserMarkdownMetadata(lsVersion) {
  if (typeof lsVersion !== "string") {
    return false;
  }
  const match = /^v?(\d+)\.(\d+)/.exec(lsVersion.trim());
  if (!match) {
    return false;
  }
  const major = Number.parseInt(match[1], 10);
  const minor = Number.parseInt(match[2], 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) {
    return false;
  }
  return major > 2 || major === 2 && minor >= 38;
}
var VALID_MODES = /* @__PURE__ */ new Set([
  "local_only",
  "signed_out",
  "personal_bypass",
  "authorized_family",
  "restricted_family"
]);
function parseQuotaStateSnapshotFast(rawText) {
  if (!rawText || rawText.length > MAX_STATE_FILE_BYTES) {
    return null;
  }
  let raw;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const obj = raw;
  if (obj.schemaVersion !== void 0 && obj.schemaVersion !== 2) {
    return null;
  }
  const rawMode = obj.mode;
  if (typeof rawMode !== "string" || !VALID_MODES.has(rawMode)) {
    return null;
  }
  if (obj.buckets !== void 0 && !Array.isArray(obj.buckets)) {
    return null;
  }
  const buckets = [];
  for (const item of obj.buckets ?? []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const b = item;
    if (typeof b.bucketId !== "string" || b.bucketId.length < 2 || isFlowBucket2(b.bucketId)) {
      continue;
    }
    const remainingPpm = typeof b.remainingPpm === "number" && Number.isFinite(b.remainingPpm) ? Math.max(0, Math.min(PPM_SCALE2, Math.round(b.remainingPpm))) : typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction) ? Math.max(0, Math.min(PPM_SCALE2, Math.round(b.remainingFraction * PPM_SCALE2))) : null;
    if (remainingPpm === null) {
      continue;
    }
    const remainingFraction = typeof b.remainingFraction === "number" && Number.isFinite(b.remainingFraction) ? Math.max(0, Math.min(1, b.remainingFraction)) : remainingPpm / PPM_SCALE2;
    const resetAtMs = typeof b.resetAtMs === "number" && Number.isFinite(b.resetAtMs) && b.resetAtMs >= 0 ? b.resetAtMs : null;
    buckets.push({
      bucketId: b.bucketId,
      displayName: typeof b.displayName === "string" && b.displayName ? b.displayName : b.bucketId,
      groupName: typeof b.groupName === "string" && b.groupName ? b.groupName : "Models",
      window: typeof b.window === "string" && b.window ? b.window : b.bucketId.includes("weekly") ? "7d" : "5h",
      remainingFraction,
      remainingPpm,
      resetTimeIso: typeof b.resetTimeIso === "string" ? b.resetTimeIso : null,
      resetAtMs,
      untouched: Boolean(b.untouched),
      likelyReset: Boolean(b.likelyReset)
    });
  }
  const myBucketBudgets = [];
  for (const item of Array.isArray(obj.myBucketBudgets) ? obj.myBucketBudgets : []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const mb = item;
    if (typeof mb.bucketId !== "string" || typeof mb.windowResetAtMs !== "number") {
      continue;
    }
    myBucketBudgets.push({
      bucketId: mb.bucketId,
      windowResetAtMs: mb.windowResetAtMs,
      allocatedPpm: typeof mb.allocatedPpm === "number" ? mb.allocatedPpm : 25e4,
      burstMaxPpm: typeof mb.burstMaxPpm === "number" ? mb.burstMaxPpm : 5e5,
      approvedExtraPpm: typeof mb.approvedExtraPpm === "number" ? mb.approvedExtraPpm : 0,
      myUsedPpm: typeof mb.myUsedPpm === "number" ? mb.myUsedPpm : 0,
      poolOfficialRemainingPpm: typeof mb.poolOfficialRemainingPpm === "number" ? mb.poolOfficialRemainingPpm : null,
      ...typeof mb.elasticFreezeFloorPpm === "number" && Number.isFinite(mb.elasticFreezeFloorPpm) ? { elasticFreezeFloorPpm: Math.max(0, Math.min(PPM_SCALE2, Math.round(mb.elasticFreezeFloorPpm))) } : {},
      elasticFrozen: Boolean(mb.elasticFrozen),
      hardBlockEnabled: mb.hardBlockEnabled !== false
    });
  }
  const peerActiveLeases = [];
  for (const item of Array.isArray(obj.peerActiveLeases) ? obj.peerActiveLeases : []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const l = item;
    if (typeof l.leaseId !== "string" || typeof l.bucketId !== "string" || typeof l.expiresAtMs !== "number") {
      continue;
    }
    const kind = l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal" ? l.workloadKind : "interactive";
    peerActiveLeases.push({
      leaseId: l.leaseId,
      bucketId: l.bucketId,
      workloadKind: kind,
      estBurnPpmPerMin: typeof l.estBurnPpmPerMin === "number" ? l.estBurnPpmPerMin : 0,
      expiresAtMs: l.expiresAtMs,
      e2eeHintBlob: typeof l.e2eeHintBlob === "string" ? l.e2eeHintBlob : null,
      ...typeof l.isOwnOtherDevice === "boolean" ? { isOwnOtherDevice: l.isOwnOtherDevice } : {}
    });
  }
  const rawCredits = obj.credits && typeof obj.credits === "object" && !Array.isArray(obj.credits) ? obj.credits : null;
  const rawQuiet = obj.quietHours && typeof obj.quietHours === "object" && !Array.isArray(obj.quietHours) ? obj.quietHours : null;
  const quietHours = rawQuiet ? {
    enabled: Boolean(rawQuiet.enabled),
    startHour: typeof rawQuiet.startHour === "number" && Number.isFinite(rawQuiet.startHour) ? Math.max(0, Math.min(23, Math.floor(rawQuiet.startHour))) : 23,
    endHour: typeof rawQuiet.endHour === "number" && Number.isFinite(rawQuiet.endHour) ? Math.max(0, Math.min(23, Math.floor(rawQuiet.endHour))) : 8,
    maxUtilizationPpm: typeof rawQuiet.maxUtilizationPpm === "number" && Number.isFinite(rawQuiet.maxUtilizationPpm) ? Math.max(0, Math.min(PPM_SCALE2, Math.round(rawQuiet.maxUtilizationPpm))) : 6e5
  } : void 0;
  const locale = obj.locale === "en" ? "en" : "zh-CN";
  const updatedAtMs = typeof obj.updatedAtMs === "number" && Number.isFinite(obj.updatedAtMs) ? obj.updatedAtMs : 0;
  return {
    schemaVersion: 2,
    locale,
    updatedAtMs,
    ...typeof obj.quotaUpdatedAtMs === "number" && Number.isFinite(obj.quotaUpdatedAtMs) ? { quotaUpdatedAtMs: obj.quotaUpdatedAtMs } : {},
    ...typeof obj.grantsUpdatedAtMs === "number" && Number.isFinite(obj.grantsUpdatedAtMs) ? { grantsUpdatedAtMs: obj.grantsUpdatedAtMs } : obj.grantsUpdatedAtMs === null ? { grantsUpdatedAtMs: null } : {},
    lsVersion: typeof obj.lsVersion === "string" ? obj.lsVersion : null,
    mode: rawMode,
    activeAccountBlindId: typeof obj.activeAccountBlindId === "string" ? obj.activeAccountBlindId : null,
    confirmedAccountFingerprint: typeof obj.confirmedAccountFingerprint === "string" ? obj.confirmedAccountFingerprint : null,
    pendingSwitch: Boolean(obj.pendingSwitch),
    ...typeof obj.storageUnverified === "boolean" ? { storageUnverified: obj.storageUnverified } : {},
    ...typeof obj.reportingPaused === "boolean" ? { reportingPaused: obj.reportingPaused } : {},
    ...typeof obj.inFlightReservedPpm === "number" && Number.isFinite(obj.inFlightReservedPpm) ? { inFlightReservedPpm: Math.max(0, Math.min(PPM_SCALE2, Math.round(obj.inFlightReservedPpm))) } : {},
    ...typeof obj.promptCreditsUnexpectedDrop === "boolean" ? { promptCreditsUnexpectedDrop: obj.promptCreditsUnexpectedDrop } : {},
    ...typeof obj.previousAvailablePromptCredits === "number" && Number.isFinite(obj.previousAvailablePromptCredits) ? { previousAvailablePromptCredits: obj.previousAvailablePromptCredits } : obj.previousAvailablePromptCredits === null ? { previousAvailablePromptCredits: null } : {},
    zeroCreditBurnEnabled: obj.zeroCreditBurnEnabled !== false,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: typeof obj.economyAutoActivateBelowPpm === "number" ? obj.economyAutoActivateBelowPpm : 15e4,
    economyTargetModel: typeof obj.economyTargetModel === "string" && obj.economyTargetModel.trim() ? obj.economyTargetModel.trim() : "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm: typeof obj.swarmPreflightMinRemainingPpm === "number" ? obj.swarmPreflightMinRemainingPpm : 2e5,
    softWarn80Ppm: typeof obj.softWarn80Ppm === "number" ? obj.softWarn80Ppm : 8e5,
    sprintWarn95Ppm: typeof obj.sprintWarn95Ppm === "number" ? obj.sprintWarn95Ppm : 95e4,
    hardBlock100Ppm: typeof obj.hardBlock100Ppm === "number" ? obj.hardBlock100Ppm : 1e6,
    runawayLoopHardCapPpm: typeof obj.runawayLoopHardCapPpm === "number" ? obj.runawayLoopHardCapPpm : 105e4,
    ...quietHours ? { quietHours } : {},
    composerHudEnabled: obj.composerHudEnabled !== false,
    composerLocalStatsEnabled: obj.composerLocalStatsEnabled !== false,
    composerCoexistCompact: obj.composerCoexistCompact !== false,
    sidebarAccountSwitcherEnabled: obj.sidebarAccountSwitcherEnabled !== false,
    votePopupEnabled: obj.votePopupEnabled !== false,
    credits: rawCredits ? {
      userTierId: typeof rawCredits.userTierId === "string" ? rawCredits.userTierId : null,
      userTierName: typeof rawCredits.userTierName === "string" ? rawCredits.userTierName : null,
      availablePromptCredits: typeof rawCredits.availablePromptCredits === "number" ? rawCredits.availablePromptCredits : null,
      availableFlowCredits: null,
      monthlyPromptCredits: typeof rawCredits.monthlyPromptCredits === "number" ? rawCredits.monthlyPromptCredits : null,
      monthlyFlowCredits: null
    } : null,
    buckets,
    myBucketBudgets,
    peerActiveLeases,
    ...Array.isArray(obj.reconciliation) ? { reconciliation: obj.reconciliation } : {},
    ...Array.isArray(obj.pendingGrants) ? { pendingGrants: obj.pendingGrants } : {},
    ...Array.isArray(obj.slotQueue) ? { slotQueue: obj.slotQueue } : {},
    ...typeof obj.unreadChatCount === "number" ? { unreadChatCount: obj.unreadChatCount } : {},
    ...typeof obj.activeLocalContextTokens === "number" ? { activeLocalContextTokens: obj.activeLocalContextTokens } : {},
    ...typeof obj.activeLocalCacheHitRatio === "number" ? { activeLocalCacheHitRatio: obj.activeLocalCacheHitRatio } : {},
    ...obj.syncHealth && typeof obj.syncHealth === "object" ? { syncHealth: obj.syncHealth } : {},
    ...obj.lsSchemaHealth && typeof obj.lsSchemaHealth === "object" ? { lsSchemaHealth: obj.lsSchemaHealth } : {},
    ...obj.burnRateByBucket && typeof obj.burnRateByBucket === "object" ? { burnRateByBucket: obj.burnRateByBucket } : {},
    ...typeof obj.bindingBucketId === "string" || obj.bindingBucketId === null ? { bindingBucketId: obj.bindingBucketId } : {},
    ...obj.geminiFallbackHint && typeof obj.geminiFallbackHint === "object" ? { geminiFallbackHint: obj.geminiFallbackHint } : {},
    ...obj.spikeAlert && typeof obj.spikeAlert === "object" ? { spikeAlert: obj.spikeAlert } : {},
    ...Array.isArray(obj.swarmTreeRollups) ? { swarmTreeRollups: obj.swarmTreeRollups } : {},
    ...typeof obj.configWarning === "string" || obj.configWarning === null ? { configWarning: obj.configWarning } : {}
  };
}
async function defaultReadStateFileAsync(stateFilePath, env = process.env) {
  const simulatedHangMs = Number.parseInt(String(env.AGY_FC_SIMULATE_HANG_MS ?? "0"), 10);
  if (Number.isFinite(simulatedHangMs) && simulatedHangMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, simulatedHangMs));
  }
  try {
    const stat = await fsp3.stat(stateFilePath);
    if (!stat.isFile() || stat.size > MAX_STATE_FILE_BYTES) {
      return null;
    }
    return await fsp3.readFile(stateFilePath, "utf8");
  } catch {
    return null;
  }
}
function resolveNotifiedFilePath(artifactDirectoryPath) {
  if (typeof artifactDirectoryPath !== "string" || artifactDirectoryPath.trim().length === 0) {
    return null;
  }
  return path16.join(artifactDirectoryPath.trim(), "scratch", ".agy-fc-notified.json");
}
function readNotifiedStore(notifiedPath) {
  try {
    if (!fs17.existsSync(notifiedPath)) {
      return {};
    }
    const raw = fs17.readFileSync(notifiedPath, "utf8");
    if (!raw || raw.length > 64 * 1024) {
      return {};
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
}
function writeNotifiedStore(notifiedPath, store) {
  try {
    atomicWriteFileSync2(notifiedPath, JSON.stringify(store));
  } catch {
  }
}
function filterAndRecordDebouncedBands(params) {
  const {
    artifactDirectoryPath,
    debounceKey,
    additionalClearKeys,
    candidateBands,
    windowResetAtMs,
    allClearNow,
    nowMs
  } = params;
  const notifiedPath = resolveNotifiedFilePath(artifactDirectoryPath);
  if (!notifiedPath || !debounceKey) {
    return new Set(candidateBands);
  }
  const store = readNotifiedStore(notifiedPath);
  const existing = store[debounceKey];
  if (allClearNow) {
    let changed = false;
    for (const k of [debounceKey, ...additionalClearKeys ?? []]) {
      if (k && store[k]) {
        delete store[k];
        changed = true;
      }
    }
    if (changed) {
      writeNotifiedStore(notifiedPath, store);
    }
    return /* @__PURE__ */ new Set();
  }
  const windowChanged = existing !== void 0 && existing.windowResetAtMs !== null && windowResetAtMs !== null && existing.windowResetAtMs !== windowResetAtMs;
  const alreadyNotified = new Set(
    !existing || windowChanged || !Array.isArray(existing.notifiedBands) ? [] : existing.notifiedBands
  );
  const newlyTriggered = /* @__PURE__ */ new Set();
  for (const band of candidateBands) {
    if (!alreadyNotified.has(band)) {
      newlyTriggered.add(band);
      alreadyNotified.add(band);
    }
  }
  if (newlyTriggered.size > 0 || windowChanged) {
    store[debounceKey] = {
      notifiedBands: [...alreadyNotified],
      windowResetAtMs,
      updatedAtMs: nowMs
    };
    writeNotifiedStore(notifiedPath, store);
  }
  return newlyTriggered;
}
function formatResetCountdownHint(resetAtMs, nowMs, locale) {
  if (resetAtMs === null) {
    return locale === "en" ? "Awaiting reset window" : "\u5373\u5C06\u81EA\u52A8\u91CD\u7F6E";
  }
  return formatDualResetTime2(resetAtMs, nowMs, locale).combined;
}
function wrapParenthetical(text, locale) {
  return locale === "en" ? ` (${text})` : `\uFF08${text}\uFF09`;
}
function buildTerminationMessage(baseMessage, targetBucketId, resetAtMs, nowMs, locale) {
  const isEn = locale === "en";
  const bucketLabel = formatBucketTitle2(targetBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(resetAtMs, nowMs, locale);
  const lockedEmoji = QUOTA_ALERT_TIERS2.L6_LOCKED.emoji;
  const lockedLabel = formatQuotaTierLabel("L6_LOCKED", locale);
  if (baseMessage && (baseMessage.includes("\u51FA\u8DEF") || baseMessage.includes("Options to continue:"))) {
    return `${baseMessage}${wrapParenthetical(resetHint, locale)}`;
  }
  const header = baseMessage ? `${baseMessage}${resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}` : isEn ? `${lockedEmoji} [Family Quota ${lockedLabel} \xB7 0-Token Block] Your allocation for ${bucketLabel} has reached its limit (${resetHint}).` : `${lockedEmoji} [\u5BB6\u5EAD\u914D\u989D${lockedLabel} \xB7 0-Token \u5B89\u5168\u62E6\u622A] \u5F53\u524D ${bucketLabel} \u7684\u4E2A\u4EBA\u9650\u989D\u5DF2\u8FBE\u4E0A\u9650\uFF08${resetHint}\uFF09\u3002`;
  if (isEn) {
    return `${header}

Choose any option in the Family Quota side panel to continue:
1. Request a single-window temporary override vote (>50% approval from eligible family members unlocks immediately);
2. Switch cleanly to a personal non-family account (instant zero-network bypass);
3. Wait for this window to reset automatically.`;
  }
  return `${header}

\u60A8\u53EF\u901A\u8FC7\u53F3\u4FA7\u300C\u5BB6\u5EAD\u914D\u989D\u63A7\u5236\u300D\u9762\u677F\u4EFB\u9009\u4EE5\u4E0B\u51FA\u8DEF\u7ACB\u5373\u6062\u590D\u5DE5\u4F5C\uFF1A
1. \u4E00\u952E\u53D1\u8D77\u300C\u5355\u7A97\u53E3\u4E34\u65F6\u63D0\u989D\u7533\u8BF7\u300D\uFF08\u8BF4\u660E\u7528\u9014\uFF0C\u8D85\u8FC7\u534A\u6570\u6709\u6743\u9650\u7684\u5BB6\u5EAD\u6210\u5458\u540C\u610F\u540E\u79D2\u7EA7\u5F00\u653E\u9650\u989D\uFF09\uFF1B
2. \u5408\u89C4\u5207\u6362\u81F3\u4E2A\u4EBA\u975E\u5BB6\u5EAD\u8D26\u53F7\uFF080 \u79D2\u8FDB\u5165\u7269\u7406\u65AD\u8FDE\u76F4\u901A\u6A21\u5F0F\uFF09\uFF1B
3. \u7B49\u5F85\u672C\u7A97\u53E3\u81EA\u52A8\u91CD\u7F6E\u3002`;
}
function spawnDetachedSyncWorker(req, env, customSpawner) {
  if (customSpawner) {
    customSpawner(req);
    return;
  }
  if (env.AGY_FC_DISABLE_DETACHED_SPAWN === "1") {
    return;
  }
  try {
    const syncScriptPath = path16.resolve(req.pluginRootDir, "dist", "hooks", "sync-detached.mjs");
    if (!fs17.existsSync(syncScriptPath)) {
      return;
    }
    const cliArgs = [syncScriptPath];
    if (req.mode && req.mode !== "sync") {
      cliArgs.push("--mode", req.mode);
    }
    if (req.leaseOp && req.leaseOp !== "none") {
      cliArgs.push("--lease-op", req.leaseOp);
    }
    if (req.workload) {
      cliArgs.push("--workload", req.workload);
    }
    if (req.leaseId) {
      cliArgs.push("--lease-id", req.leaseId);
    }
    if (req.bucketId) {
      cliArgs.push("--bucket-id", req.bucketId);
    }
    if (req.transcriptPath) {
      cliArgs.push("--transcript", req.transcriptPath);
    }
    if (req.conversationId) {
      cliArgs.push("--conversation-id", req.conversationId);
    }
    const nodeExe = resolveSafeNodeExecutable({ envOverride: env });
    const child = spawn2(nodeExe, cliArgs, {
      cwd: req.pluginRootDir,
      detached: true,
      stdio: "ignore",
      shell: false,
      windowsHide: true,
      env: {
        ...env,
        PLUGIN_DATA: req.pluginDataDir,
        PLUGIN_ROOT: req.pluginRootDir,
        AGY_FC_SYNC_REASON: req.reason
      }
    });
    child.unref();
  } catch {
  }
}
function isBucketStillEnforceable2(bucket, snapshotUpdatedAtMs, nowMs) {
  if (!bucket) return false;
  if (bucket.resetAtMs === null) return true;
  if (bucket.resetAtMs > nowMs) return true;
  if (bucket.remainingPpm <= 1e4) {
    const rpcConfirmedAfterReset = snapshotUpdatedAtMs > bucket.resetAtMs + 1e4;
    const pastGrace = nowMs - bucket.resetAtMs > HARD_LOCK_CLOCK_GRACE_MS2;
    return !(rpcConfirmedAfterReset && pastGrace);
  }
  return false;
}
function evaluateSingleWindowBudget(params) {
  const activeBucket = isBucketStillEnforceable2(
    params.bucket,
    params.snapshotQuotaTs,
    params.nowMs
  ) ? params.bucket : void 0;
  const activeMemberBudget = params.memberBudget && params.memberBudget.windowResetAtMs > params.nowMs ? params.memberBudget : void 0;
  const officialRemainingPpm = activeBucket?.remainingPpm ?? null;
  const officialUtilPpm = officialRemainingPpm !== null ? PPM_SCALE2 - officialRemainingPpm : 0;
  let utilizationPpm = officialUtilPpm;
  let hardBlockEnabled = true;
  if (activeMemberBudget) {
    const eff = computeEffectiveMemberBudget({
      allocatedPpm: activeMemberBudget.allocatedPpm,
      burstMaxPpm: activeMemberBudget.burstMaxPpm,
      approvedExtraPpm: activeMemberBudget.approvedExtraPpm,
      myUsedPpm: activeMemberBudget.myUsedPpm,
      poolOfficialRemainingPpm: activeMemberBudget.poolOfficialRemainingPpm ?? officialRemainingPpm,
      elasticFreezeFloorPpm: activeMemberBudget.elasticFreezeFloorPpm,
      serverElasticFrozen: activeMemberBudget.elasticFrozen
    });
    utilizationPpm = Math.max(utilizationPpm, eff.utilizationPpm);
    hardBlockEnabled = activeMemberBudget.hardBlockEnabled;
  }
  const effectiveRemainingPpm = Math.max(0, PPM_SCALE2 - utilizationPpm);
  return {
    bucketId: activeBucket?.bucketId ?? params.bucketId,
    officialRemainingPpm,
    effectiveRemainingPpm,
    utilizationPpm,
    resetAtMs: activeBucket?.resetAtMs ?? activeMemberBudget?.windowResetAtMs ?? null,
    hardBlockEnabled,
    hasData: activeBucket !== void 0 || activeMemberBudget !== void 0
  };
}
function evaluatePreToolPoolState(state, modelName, isUnpinnedSchedule, nowMs) {
  const snapshotQuotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  const bucketGroup = classifyModelBucketGroup2(modelName);
  const preferred5h = defaultFiveHourBucketForGroup2(bucketGroup);
  const preferredWeekly = defaultWeeklyBucketForGroup2(bucketGroup);
  const fiveHourBucket = state.buckets.find((b) => b.bucketId === preferred5h) ?? state.buckets.find((b) => b.bucketId.startsWith(bucketGroup) && b.window === "5h") ?? (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-5h") : void 0);
  const weeklyBucket = state.buckets.find((b) => b.bucketId === preferredWeekly) ?? state.buckets.find(
    (b) => b.bucketId.startsWith(bucketGroup) && (b.window === "7d" || b.bucketId.includes("weekly"))
  ) ?? (bucketGroup === "argon" ? state.buckets.find((b) => b.bucketId === "3p-weekly") : void 0);
  const fiveHourBucketId = fiveHourBucket?.bucketId ?? preferred5h;
  const weeklyBucketId = weeklyBucket?.bucketId ?? preferredWeekly;
  const eval5h = evaluateSingleWindowBudget({
    bucketId: fiveHourBucketId,
    bucket: fiveHourBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === fiveHourBucketId),
    snapshotQuotaTs,
    nowMs
  });
  const evalWeekly = evaluateSingleWindowBudget({
    bucketId: weeklyBucketId,
    bucket: weeklyBucket,
    memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === weeklyBucketId),
    snapshotQuotaTs,
    nowMs
  });
  const candidates = [eval5h, evalWeekly];
  if (isUnpinnedSchedule) {
    const seenIds = /* @__PURE__ */ new Set([fiveHourBucketId, weeklyBucketId]);
    for (const b of state.buckets) {
      if (isFlowBucket2(b.bucketId) || seenIds.has(b.bucketId)) continue;
      seenIds.add(b.bucketId);
      candidates.push(
        evaluateSingleWindowBudget({
          bucketId: b.bucketId,
          bucket: b,
          memberBudget: state.myBucketBudgets.find((mb) => mb.bucketId === b.bucketId),
          snapshotQuotaTs,
          nowMs
        })
      );
    }
    for (const mb of state.myBucketBudgets) {
      if (isFlowBucket2(mb.bucketId) || seenIds.has(mb.bucketId)) continue;
      seenIds.add(mb.bucketId);
      candidates.push(
        evaluateSingleWindowBudget({
          bucketId: mb.bucketId,
          bucket: state.buckets.find((b) => b.bucketId === mb.bucketId),
          memberBudget: mb,
          snapshotQuotaTs,
          nowMs
        })
      );
    }
  }
  const hardLockedCandidates = candidates.filter(
    (c) => c.officialRemainingPpm !== null && c.officialRemainingPpm <= 1e4
  );
  hardLockedCandidates.sort((a, b) => {
    const aWk = a.bucketId.includes("weekly") ? 0 : 1;
    const bWk = b.bucketId.includes("weekly") ? 0 : 1;
    if (aWk !== bWk) return aWk - bWk;
    return (a.officialRemainingPpm ?? 0) - (b.officialRemainingPpm ?? 0);
  });
  const hardLockWinner = hardLockedCandidates[0] ?? null;
  const activeCandidates = candidates.filter((c) => c.hasData);
  const poolToSort = activeCandidates.length > 0 ? activeCandidates : [eval5h];
  poolToSort.sort((a, b) => {
    if (a.effectiveRemainingPpm !== b.effectiveRemainingPpm) {
      return a.effectiveRemainingPpm - b.effectiveRemainingPpm;
    }
    const aWk = a.bucketId.includes("weekly") ? 0 : 1;
    const bWk = b.bucketId.includes("weekly") ? 0 : 1;
    return aWk - bWk;
  });
  const binding = poolToSort[0];
  return {
    fiveHourBucketId,
    weeklyBucketId,
    bindingBucketId: binding.bucketId,
    effectiveRemainingPpm: binding.effectiveRemainingPpm,
    officialRemainingPpm: binding.officialRemainingPpm,
    utilizationPpm: binding.utilizationPpm,
    resetAtMs: binding.resetAtMs,
    hardBlockEnabled: binding.hardBlockEnabled,
    freePoolHardLockBucketId: hardLockWinner?.bucketId ?? null,
    freePoolHardLockResetAtMs: hardLockWinner?.resetAtMs ?? null,
    bucketGroup
  };
}
function handleSessionStart(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (state?.mode === "personal_bypass") {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "session_start_identity_probe",
        mode: "identity-probe",
        leaseOp: "none"
      },
      env,
      onSpawnDetached
    );
    return {};
  }
  const quotaTs = state ? state.quotaUpdatedAtMs ?? state.updatedAtMs : 0;
  if (!state || nowMs - quotaTs > SESSION_WARMUP_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "session_start",
        mode: "sync",
        leaseOp: "none"
      },
      env,
      onSpawnDetached
    );
  }
  if (!state) {
    return {};
  }
  const activeHeavyPeerLeases = state.peerActiveLeases.filter(
    (l) => !l.isOwnOtherDevice && l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal")
  );
  const leaseDebounceKey = input.conversationId ? `lease:${input.conversationId}` : void 0;
  if (activeHeavyPeerLeases.length === 0) {
    filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
      debounceKey: leaseDebounceKey,
      candidateBands: [],
      windowResetAtMs: null,
      allClearNow: true,
      nowMs
    });
    return {};
  }
  if (supportsUserMarkdownMetadata(state.lsVersion)) {
    const fired = filterAndRecordDebouncedBands({
      artifactDirectoryPath: input.artifactDirectoryPath,
      debounceKey: leaseDebounceKey,
      candidateBands: ["peer_lease"],
      windowResetAtMs: activeHeavyPeerLeases[0].expiresAtMs,
      allClearNow: false,
      nowMs
    });
    if (fired.has("peer_lease")) {
      const locale = state.locale === "en" ? "en" : "zh-CN";
      const bucketsText = [
        ...new Set(activeHeavyPeerLeases.map((l) => formatBucketTitle2(l.bucketId, locale, "full")))
      ].join(locale === "en" ? ", " : "\u3001");
      const sidecarLive = isSidecarHeartbeatFresh(pluginDataDir, nowMs);
      const panelSuffix = sidecarLive ? locale === "en" ? "check the [Family Quota Panel](sidecar://agy-family-control/monitor/)." : "\u67E5\u770B\u53F3\u4FA7 [\u5BB6\u5EAD\u914D\u989D\u9762\u677F](sidecar://agy-family-control/monitor/)\u3002" : locale === "en" ? "call the `fc_panel` tool to inspect live quota and leases." : "\u8C03\u7528 `fc_panel` \u5DE5\u5177\u67E5\u770B\u5B9E\u65F6\u914D\u989D\u4E0E\u79DF\u7EA6\u72B6\u6001\u3002";
      return {
        injectSteps: [
          {
            systemMessage: {
              systemMessage: "",
              metadata: {
                user_markdown: locale === "en" ? `${QUOTA_ALERT_TIERS2.L4_WARNING.emoji} **Shared Family Pool Busy**: Another family member is running a heavy task (\`/swarm\` or \`/goal\`) on **${bucketsText}**. Consider staggering concurrent runs or ${panelSuffix}` : `${QUOTA_ALERT_TIERS2.L4_WARNING.emoji} **\u5BB6\u5EAD\u5171\u4EAB\u53F7\u5FD9\u788C\u63D0\u793A**\uFF1A\u5F53\u524D\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6B63\u5728 **${bucketsText}** \u8FD0\u884C\u9AD8\u8D1F\u8F7D\u4EFB\u52A1\uFF08\`/swarm\` \u6216 \`/goal\`\uFF09\u3002\u5EFA\u8BAE\u9519\u5CF0\u5E76\u53D1\u6216${panelSuffix}`
              }
            }
          }
        ]
      };
    }
  }
  return {};
}
function handlePreInvocation(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state) {
    return {};
  }
  if (state.mode === "personal_bypass") {
    if (hasAppStorageChangedSinceSnapshot(state, nowMs, env)) {
      spawnDetachedSyncWorker(
        {
          transcriptPath: input.transcriptPath ?? "",
          conversationId: input.conversationId ?? "",
          pluginDataDir,
          pluginRootDir,
          reason: "session_start_identity_probe",
          mode: "identity-probe",
          leaseOp: "none"
        },
        env,
        onSpawnDetached
      );
    }
    return {};
  }
  const invocationNum = typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum) ? Math.max(0, Math.floor(input.invocationNum)) : 0;
  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    lastUserInput: input.lastUserInput ?? null,
    nowMs
  });
  if (decision.action === "allow_silent_bypass") {
    return {};
  }
  const locale = state.locale === "en" ? "en" : "zh-CN";
  if (decision.action === "block_terminate") {
    const isImmediateHardBlock = IMMEDIATE_HARD_BLOCK_REASONS.has(decision.reasonCode);
    if (isImmediateHardBlock || invocationNum === 0 || invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS && decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE") {
      return {
        injectSteps: [
          {
            errorMessage: {
              userMessage: buildTerminationMessage(
                decision.userMessage,
                decision.bindingBucketId || decision.targetBucketId,
                decision.resetAtMs,
                nowMs,
                locale
              )
            }
          }
        ],
        terminationBehavior: "terminate"
      };
    }
    return {};
  }
  if (invocationNum === 0 && state.mode === "authorized_family" && typeof input.lastUserInput === "string" && HEAVY_INTENT_RE2.test(input.lastUserInput)) {
    const workloadKind = SWARM_INTENT_RE.test(input.lastUserInput) ? "heavy_swarm" : "heavy_goal";
    const convId = input.conversationId ?? "";
    const existing = readLocalActiveLease(pluginDataDir, nowMs);
    const leaseId = existing && existing.conversationId === convId ? existing.leaseId : randomUUID3();
    const bucketId = defaultFiveHourBucketForGroup2(classifyModelBucketGroup2(input.modelName));
    writeLocalActiveLease(pluginDataDir, {
      leaseId,
      conversationId: convId,
      bucketId,
      workloadKind,
      acquiredAtMs: existing?.acquiredAtMs ?? nowMs,
      lastRenewedAtMs: nowMs,
      activeWorkers: Math.max(1, existing?.activeWorkers ?? 1)
    });
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: convId,
        pluginDataDir,
        pluginRootDir,
        reason: "pre_invocation_lease",
        mode: "sync",
        leaseOp: "acquire",
        workload: workloadKind,
        leaseId,
        bucketId
      },
      env,
      onSpawnDetached
    );
  }
  if (invocationNum > 0) {
    return {};
  }
  const bindingBucketId = decision.bindingBucketId || decision.targetBucketId;
  const modelGroup = classifyModelBucketGroup2(input.modelName);
  const group5hBucketId = defaultFiveHourBucketForGroup2(modelGroup);
  const groupWeeklyBucketId = defaultWeeklyBucketForGroup2(modelGroup);
  const quotaDebounceKey = input.conversationId ? `${input.conversationId}:${bindingBucketId}` : void 0;
  const groupQuotaClearKeys = input.conversationId ? [`${input.conversationId}:${group5hBucketId}`, `${input.conversationId}:${groupWeeklyBucketId}`] : void 0;
  const leaseDebounceKey = input.conversationId ? `lease:${input.conversationId}` : void 0;
  const quotaCandidateBands = [];
  if (decision.action === "warn_95_sprint") {
    quotaCandidateBands.push("warn_l5");
  } else if (decision.action === "warn_80_advisory") {
    quotaCandidateBands.push("warn_l4");
  } else if (decision.action === "warn_l3_notice") {
    quotaCandidateBands.push("warn_l3");
  }
  const activeDriftAlert = (state.reconciliation ?? []).find(
    (r) => r.status === "alert_unattributed" || r.status === "alert_ghost_drop"
  );
  if (activeDriftAlert) {
    quotaCandidateBands.push("drift_alert");
  }
  const newlyTriggeredQuota = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    debounceKey: quotaDebounceKey,
    additionalClearKeys: groupQuotaClearKeys,
    candidateBands: quotaCandidateBands,
    windowResetAtMs: decision.resetAtMs,
    allClearNow: quotaCandidateBands.length === 0,
    nowMs
  });
  const hasPeerLeases = decision.peerCollisionLeases.length > 0;
  const newlyTriggeredLease = filterAndRecordDebouncedBands({
    artifactDirectoryPath: input.artifactDirectoryPath,
    debounceKey: leaseDebounceKey,
    candidateBands: hasPeerLeases ? ["peer_lease"] : [],
    windowResetAtMs: decision.peerCollisionLeases[0]?.expiresAtMs ?? null,
    allClearNow: !hasPeerLeases,
    nowMs
  });
  if (newlyTriggeredQuota.size === 0 && newlyTriggeredLease.size === 0) {
    return {};
  }
  const markdownSegments = [];
  if ((newlyTriggeredQuota.has("warn_l5") || newlyTriggeredQuota.has("warn_l4") || newlyTriggeredQuota.has("warn_l3")) && decision.userMessage) {
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    markdownSegments.push(`${decision.userMessage}${wrapParenthetical(resetHint, locale)}`);
  }
  if (newlyTriggeredLease.has("peer_lease")) {
    const targetLabel = formatBucketTitle2(bindingBucketId, locale, "full");
    markdownSegments.push(
      locale === "en" ? `${QUOTA_ALERT_TIERS2.L4_WARNING.emoji} **Peer Lease Contention Notice**: Another family member holds an active heavy-workload lease (\`/swarm\` / \`/goal\`) on **${targetLabel}**. Concurrent runs may hit HTTP 429 rate limits.` : `${QUOTA_ALERT_TIERS2.L4_WARNING.emoji} **\u534F\u540C\u79DF\u7EA6\u9632\u649E\u8F66\u63D0\u9192**\uFF1A\u5171\u4EAB\u6C60 **${targetLabel}** \u6B63\u6709\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6301\u6709\u6D3B\u8DC3\u9AD8\u8D1F\u8F7D\u79DF\u7EA6\uFF08\`/swarm\` / \`/goal\`\uFF09\uFF0C\u5E76\u53D1\u5927\u4EFB\u52A1\u53EF\u80FD\u89E6\u53D1 429 \u9650\u6D41\u3002`
    );
  }
  if (newlyTriggeredQuota.has("drift_alert") && activeDriftAlert) {
    const driftLabel = formatBucketTitle2(activeDriftAlert.bucketId, locale, "full");
    markdownSegments.push(
      locale === "en" ? `\u{1F6A8} **Family Quota Reconciliation Alert (${driftLabel})**: Official usage is **${activeDriftAlert.officialUsedPct.toFixed(1)}%**, while enrolled devices reported **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%** (**${activeDriftAlert.unattributedGapPct.toFixed(1)}%** unattributed gap). Check the web dashboard for investigation.` : `\u{1F6A8} **\u5BB6\u5EAD\u914D\u989D\u9632\u5077\u8DD1\u5BF9\u8D26\u544A\u8B66\uFF08${driftLabel}\uFF09**\uFF1A\u5B98\u65B9\u5B9E\u9645\u5DF2\u8017 **${activeDriftAlert.officialUsedPct.toFixed(1)}%**\uFF0C\u5DF2\u88C5\u8F7D\u63D2\u4EF6\u6210\u5458\u5408\u8BA1\u4E0A\u62A5 **${activeDriftAlert.reportedTotalUsedPct.toFixed(1)}%**\uFF0C\u5B58\u5728 **${activeDriftAlert.unattributedGapPct.toFixed(1)}%** \u672A\u5F52\u56E0\u6D88\u8017\uFF0C\u7591\u4F3C\u5B58\u5728\u672A\u88C5\u63D2\u4EF6\u6210\u5458\u6216\u62FC\u8F66\u5077\u8DD1\uFF0C\u8BF7\u524D\u5F80\u7F51\u9875\u63A7\u5236\u53F0\u6392\u67E5\uFF01`
    );
  }
  const canRenderUserMarkdown = supportsUserMarkdownMetadata(state.lsVersion);
  if (!canRenderUserMarkdown) {
    return {};
  }
  if (markdownSegments.length > 0) {
    return {
      injectSteps: [
        {
          systemMessage: {
            systemMessage: "",
            metadata: {
              user_markdown: markdownSegments.join("\n\n")
            }
          }
        }
      ],
      terminationBehavior: ""
    };
  }
  return {};
}
function handlePreToolUse(params) {
  const { input, state, nowMs } = params;
  if (!state || state.mode === "personal_bypass") {
    return { decision: "allow" };
  }
  const toolName = input.toolCall?.name;
  if (toolName !== "swarm" && toolName !== "invoke_subagent" && toolName !== "run_workflow" && toolName !== "schedule") {
    return { decision: "allow" };
  }
  const args = input.toolCall?.args && typeof input.toolCall.args === "object" && !Array.isArray(input.toolCall.args) ? input.toolCall.args : {};
  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action !== "add" && action !== "model") {
      return { decision: "allow" };
    }
  }
  const explicitModel = typeof args.model === "string" && args.model.trim().length > 0 ? args.model.trim() : typeof input.modelName === "string" && input.modelName.trim().length > 0 ? input.modelName.trim() : null;
  const isScheduleTool = toolName === "schedule";
  const locale = state.locale === "en" ? "en" : "zh-CN";
  const pool = evaluatePreToolPoolState(
    state,
    explicitModel,
    isScheduleTool && explicitModel === null,
    nowMs
  );
  const bindingLabel = formatBucketTitle2(pool.bindingBucketId, locale, "full");
  const resetHint = formatResetCountdownHint(pool.resetAtMs, nowMs, locale);
  const lockedEmoji = QUOTA_ALERT_TIERS2.L6_LOCKED.emoji;
  const lockedLabel = formatQuotaTierLabel("L6_LOCKED", locale);
  if (state.mode === "restricted_family") {
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} [${lockedLabel}] This shared family account is restricted (0 quota); ${isScheduleTool ? "scheduled tasks" : "subagent/swarm spawning"} is blocked.` : `${lockedEmoji} [${lockedLabel}] \u5F53\u524D\u5BB6\u5EAD\u5171\u4EAB\u8D26\u53F7\u5904\u4E8E\u53D7\u9650 0 \u914D\u989D\u72B6\u6001\uFF0C\u5DF2\u62E6\u622A${isScheduleTool ? "\u5B9A\u65F6\u8C03\u5EA6\u4EFB\u52A1" : "\u5B50\u4EE3\u7406/\u7FA4\u667A\u6D3E\u751F"}\u3002`
    };
  }
  if (state.zeroCreditBurnEnabled && state.promptCreditsUnexpectedDrop) {
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} [Paid Prompt Credits Drop Lock] Unexpected drop in shared Prompt Credits detected (${bindingLabel}). Tool execution blocked\u2014verify AI Credit Overages is set to 'Never'.` : `${lockedEmoji} [\u4ED8\u8D39 AI Credits \u975E\u9884\u671F\u6263\u51CF\u786C\u9501] \u68C0\u6D4B\u5230\u5171\u4EAB Prompt Credits \u4F59\u989D\u5F02\u5E38\u4E0B\u8DCC\uFF08${bindingLabel}\uFF09\uFF0C\u5DF2\u7ACB\u5373\u62E6\u622A\u5DE5\u5177\u8C03\u7528\uFF01\u8BF7\u5148\u6838\u5BF9 AI Credit Overages \u8BBE\u4E3A Never\u3002`
    };
  }
  if (state.zeroCreditBurnEnabled && pool.freePoolHardLockBucketId) {
    const hardLockLabel = formatBucketTitle2(pool.freePoolHardLockBucketId, locale, "full");
    const hardLockReset = formatResetCountdownHint(pool.freePoolHardLockResetAtMs, nowMs, locale);
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} Antigravity free pool (${hardLockLabel}) has <=1% remaining (${hardLockReset}). Paid AI Credits protection lock engaged; ${isScheduleTool ? "scheduled task" : "subagent spawning"} is blocked.` : `${lockedEmoji} Antigravity \u514D\u8D39\u914D\u989D\u6C60\uFF08${hardLockLabel}\uFF09\u5269\u4F59\u4E0D\u8DB3 1%\uFF08${hardLockReset}\uFF09\uFF0C\u5DF2\u89E6\u53D1\u4ED8\u8D39 AI Credits \u9632\u6263\u786C\u9501\uFF0C\u7981\u6B62${isScheduleTool ? "\u521B\u5EFA\u5B9A\u65F6\u4EFB\u52A1" : "\u6D3E\u751F\u5B50\u4EE3\u7406"}\u3002`
    };
  }
  if (pool.hardBlockEnabled && pool.effectiveRemainingPpm === 0) {
    return {
      decision: "deny",
      reason: locale === "en" ? `${lockedEmoji} [${lockedLabel}] Your effective quota for ${bindingLabel} is 100% exhausted (${resetHint}). Request a family temporary override vote or wait for reset.` : `${lockedEmoji} [${lockedLabel}] \u5F53\u524D ${bindingLabel} \u4E2A\u4EBA\u53EF\u7528\u9650\u989D\u5DF2 100% \u8017\u5C3D\uFF08${resetHint}\uFF09\uFF0C\u5DF2\u62E6\u622A\u6267\u884C\u3002\u8BF7\u53D1\u8D77\u5BB6\u5EAD\u4E34\u65F6\u63D0\u989D\u6295\u7968\u6216\u7B49\u5F85\u91CD\u7F6E\u3002`
    };
  }
  let fanOutCount = 1;
  if (toolName === "swarm") {
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      fanOutCount = args.tasks.length;
    } else if (typeof args.n === "number" && Number.isFinite(args.n) && args.n > 1) {
      fanOutCount = Math.floor(args.n);
    }
  } else if (toolName === "run_workflow") {
    fanOutCount = 2;
  }
  const alertTier = classifyQuotaAlertTier2({
    utilizationPpm: pool.utilizationPpm,
    officialRemainingPpm: pool.officialRemainingPpm,
    hardLocked: false,
    promptCreditsUnexpectedDrop: state.promptCreditsUnexpectedDrop
  });
  const activePeerHeavyLeases = state.peerActiveLeases.filter(
    (l) => !l.isOwnOtherDevice && l.expiresAtMs > nowMs && (l.workloadKind === "heavy_swarm" || l.workloadKind === "heavy_goal") && (l.bucketId === pool.fiveHourBucketId || l.bucketId === pool.weeklyBucketId || isScheduleTool)
  );
  const isL5OrCriticalRemaining = alertTier.tier === "L5_CRITICAL" || pool.effectiveRemainingPpm <= 15e4;
  const hasPeerHeavyLease = activePeerHeavyLeases.length > 0;
  const isLargeFanOutUnderHalf = fanOutCount >= 4 && pool.effectiveRemainingPpm < 5e5;
  const isScheduleUnderHalf = isScheduleTool && pool.effectiveRemainingPpm < 5e5;
  const remPct = (pool.effectiveRemainingPpm / 1e4).toFixed(0);
  const tierLabel = formatQuotaTierLabel(alertTier.tier, locale);
  if (isL5OrCriticalRemaining || hasPeerHeavyLease || isLargeFanOutUnderHalf || isScheduleUnderHalf) {
    const reasonsZh = [];
    const reasonsEn = [];
    if (isL5OrCriticalRemaining) {
      reasonsZh.push(`\u6C34\u4F4D\u5904\u4E8E\u300C${tierLabel}\u300D\uFF08\u4EC5\u5269 ${remPct}%\uFF09`);
      reasonsEn.push(`pool is at ${tierLabel} (${remPct}% left)`);
    }
    if (hasPeerHeavyLease) {
      reasonsZh.push("\u5176\u4ED6\u5BB6\u5EAD\u6210\u5458\u6B63\u6301\u6709\u91CD\u578B\u79DF\u7EA6\uFF08\u5E76\u53D1\u6613\u649E 429 \u9650\u6D41\uFF09");
      reasonsEn.push("another family member holds an active heavy lease (429 collision risk)");
    }
    if (isLargeFanOutUnderHalf) {
      reasonsZh.push(`\u672C\u6B21\u5C06\u5E76\u53D1\u6D3E\u751F ${fanOutCount} \u4E2A\u5B50\u4EE3\u7406\u4E14\u4F59\u91CF\u4E0D\u8DB3 50%\uFF08\u5F53\u524D ${remPct}%\uFF09`);
      reasonsEn.push(`high fan-out (${fanOutCount} workers) while pool is below 50% (${remPct}% left)`);
    }
    if (isScheduleUnderHalf) {
      reasonsZh.push(`\u65E0\u4EBA\u503C\u5B88\u5B9A\u65F6\u4EFB\u52A1\uFF08schedule\uFF09\u53EF\u80FD\u6301\u7EED\u62BD\u5E72\u4E0D\u8DB3 50% \u7684\u5171\u4EAB\u6C60\uFF08\u5F53\u524D ${remPct}%\uFF09`);
      reasonsEn.push(`unattended schedule task risks draining shared pool below 50% (${remPct}% left)`);
    }
    const badgeEmoji = isL5OrCriticalRemaining ? QUOTA_ALERT_TIERS2.L5_CRITICAL.emoji : QUOTA_ALERT_TIERS2.L4_WARNING.emoji;
    return {
      decision: "force_ask",
      reason: locale === "en" ? `${badgeEmoji} [Antigravity Mandatory Confirmation \xB7 ${bindingLabel}] ${reasonsEn.join("; ")} (${resetHint}). This plugin never auto-downgrades your model. Confirm to proceed?` : `${badgeEmoji} [Antigravity \u5F3A\u5236\u4E8C\u6B21\u786E\u8BA4 \xB7 ${bindingLabel}] ${reasonsZh.join("\uFF1B")}\uFF08${resetHint}\uFF1B\u63D2\u4EF6\u7EDD\u4E0D\u81EA\u52A8\u964D\u6863\u60A8\u7684\u6A21\u578B\uFF09\u3002\u662F\u5426\u786E\u8BA4\u7EE7\u7EED\uFF1F`
    };
  }
  if (pool.effectiveRemainingPpm < 25e4 && fanOutCount >= 2) {
    const estLow = Math.min(90, Math.max(4, fanOutCount * 4));
    const estHigh = Math.min(99, Math.max(8, fanOutCount * 6 + 1));
    return {
      decision: "ask",
      reason: locale === "en" ? `${QUOTA_ALERT_TIERS2.L4_WARNING.emoji} [Antigravity Quota ${tierLabel}] ${bindingLabel} has only ${remPct}% remaining (${resetHint}). Spawning ${fanOutCount} worker(s) is estimated to use ~${estLow}%\u2013${estHigh}% quota (this plugin never auto-downgrades your model). Continue?` : `${QUOTA_ALERT_TIERS2.L4_WARNING.emoji} [Antigravity \u7528\u91CF${tierLabel}] \u5F53\u524D\u5BB6\u5EAD ${bindingLabel} \u53EF\u7528\u9650\u989D\u4EC5\u5269 ${remPct}%\uFF08${resetHint}\uFF09\uFF0C\u672C\u6B21\u64CD\u4F5C\u5C06\u5E76\u53D1\u6D3E\u751F ${fanOutCount} \u4E2A\u5B50\u4EE3\u7406\uFF0C\u9884\u8BA1\u6D88\u8017\u7EA6 ${estLow}%~${estHigh}% \u914D\u989D\uFF08\u63D2\u4EF6\u7EDD\u4E0D\u81EA\u52A8\u964D\u6863\u60A8\u7684\u6A21\u578B\uFF09\u3002\u662F\u5426\u786E\u8BA4\u7EE7\u7EED\uFF1F`
    };
  }
  return { decision: "allow" };
}
function handlePostToolUse(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state || state.mode !== "authorized_family") {
    return {};
  }
  if (typeof input.error === "string" && input.error.trim().length > 0) {
    return {};
  }
  const toolName = input.toolCall?.name;
  if (toolName !== "swarm" && toolName !== "invoke_subagent" && toolName !== "run_workflow") {
    return {};
  }
  const args = input.toolCall?.args && typeof input.toolCall.args === "object" && !Array.isArray(input.toolCall.args) ? input.toolCall.args : {};
  const convId = input.conversationId ?? "";
  const existing = readLocalActiveLease(pluginDataDir, nowMs);
  if (toolName === "swarm") {
    const action = typeof args.action === "string" ? args.action : "";
    if (action === "kill") {
      if (existing && (!convId || existing.conversationId === convId)) {
        writeLocalActiveLease(pluginDataDir, {
          ...existing,
          activeWorkers: Math.max(0, existing.activeWorkers - 1)
        });
      }
      return {};
    }
    if (action !== "add") {
      return {};
    }
  }
  const requestedModel = typeof args.model === "string" && args.model.trim().length > 0 ? args.model.trim() : input.modelName ?? null;
  const bucketId = defaultFiveHourBucketForGroup2(classifyModelBucketGroup2(requestedModel));
  let addedWorkers = 1;
  if (toolName === "swarm") {
    if (Array.isArray(args.tasks) && args.tasks.length > 0) {
      addedWorkers = args.tasks.length;
    } else if (typeof args.n === "number" && Number.isFinite(args.n) && args.n > 1) {
      addedWorkers = Math.floor(args.n);
    }
  }
  const leaseId = existing && existing.conversationId === convId ? existing.leaseId : randomUUID3();
  const nextLease = {
    leaseId,
    conversationId: convId,
    bucketId,
    workloadKind: "heavy_swarm",
    acquiredAtMs: existing && existing.conversationId === convId ? existing.acquiredAtMs : nowMs,
    lastRenewedAtMs: nowMs,
    activeWorkers: (existing && existing.conversationId === convId ? existing.activeWorkers : 0) + addedWorkers
  };
  writeLocalActiveLease(pluginDataDir, nextLease);
  spawnDetachedSyncWorker(
    {
      transcriptPath: input.transcriptPath ?? "",
      conversationId: convId,
      pluginDataDir,
      pluginRootDir,
      reason: "post_tool_use_lease",
      mode: "sync",
      leaseOp: "acquire",
      workload: "heavy_swarm",
      leaseId,
      bucketId
    },
    env,
    onSpawnDetached
  );
  return {};
}
function handlePostInvocation(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (!state || state.mode === "personal_bypass") {
    return {};
  }
  const activeLease = state.mode === "authorized_family" ? readLocalActiveLease(pluginDataDir, nowMs) : null;
  const quotaTs = state.quotaUpdatedAtMs ?? state.updatedAtMs;
  if (activeLease && nowMs - activeLease.lastRenewedAtMs >= LEASE_RENEW_INTERVAL_MS) {
    writeLocalActiveLease(pluginDataDir, {
      ...activeLease,
      lastRenewedAtMs: nowMs
    });
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? activeLease.conversationId,
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation_lease_renew",
        mode: "sync",
        leaseOp: "renew",
        workload: activeLease.workloadKind,
        leaseId: activeLease.leaseId,
        bucketId: activeLease.bucketId
      },
      env,
      onSpawnDetached
    );
  } else if (nowMs - quotaTs > POST_INVOCATION_REFRESH_STALE_MS) {
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "post_invocation",
        mode: "sync",
        leaseOp: "none"
      },
      env,
      onSpawnDetached
    );
  }
  const invocationNum = typeof input.invocationNum === "number" && Number.isFinite(input.invocationNum) ? Math.max(0, Math.floor(input.invocationNum)) : 0;
  const decision = evaluateTurnGuardrail({
    state,
    invocationNum,
    modelName: input.modelName ?? null,
    nowMs
  });
  if (decision.action !== "block_terminate") {
    return {};
  }
  const shouldTerminate = IMMEDIATE_HARD_BLOCK_REASONS.has(decision.reasonCode) || invocationNum >= RUNAWAY_LOOP_MIN_INVOCATIONS && decision.reasonCode === "RUNAWAY_LOOP_HARD_FUSE";
  if (shouldTerminate) {
    const locale = state.locale === "en" ? "en" : "zh-CN";
    const bucketId = decision.bindingBucketId || decision.targetBucketId;
    const bucketLabel = formatBucketTitle2(bucketId, locale, "full");
    const resetHint = formatResetCountdownHint(decision.resetAtMs, nowMs, locale);
    const lockedEmoji = QUOTA_ALERT_TIERS2.L6_LOCKED.emoji;
    return {
      injectSteps: [
        {
          errorMessage: {
            userMessage: decision.userMessage ? `${decision.userMessage}${decision.resetAtMs !== null ? wrapParenthetical(resetHint, locale) : ""}` : locale === "en" ? `${lockedEmoji} [Runaway Loop Hard Fuse Triggered] Unattended loop exceeded the safety limit for ${bucketLabel} (${resetHint}) and was stopped safely.` : `${lockedEmoji} [\u957F\u5FAA\u73AF\u786C\u7F13\u51B2\u4FDD\u9669\u4E1D\u89E6\u53D1] \u5F53\u524D\u65E0\u4EBA\u503C\u5B88\u5FAA\u73AF\u5DF2\u7A7F\u900F ${bucketLabel} \u5B89\u5168\u4E0A\u9650\uFF08${resetHint}\uFF09\uFF0C\u5DF2\u81EA\u52A8\u5B89\u5168\u505C\u673A\u3002`
          }
        }
      ],
      terminationBehavior: "terminate"
    };
  }
  return {};
}
function handleStop(params) {
  const { input, state, pluginDataDir, pluginRootDir, nowMs, env, onSpawnDetached } = params;
  if (input.fullyIdle === true && state?.mode !== "personal_bypass") {
    const activeLease = readLocalActiveLease(pluginDataDir, nowMs, true);
    if (activeLease) {
      clearLocalActiveLease(pluginDataDir);
    }
    spawnDetachedSyncWorker(
      {
        transcriptPath: input.transcriptPath ?? "",
        conversationId: input.conversationId ?? "",
        pluginDataDir,
        pluginRootDir,
        reason: "stop_idle",
        mode: "sync",
        leaseOp: "release",
        ...activeLease?.leaseId ? { leaseId: activeLease.leaseId } : {},
        ...activeLease?.bucketId ? { bucketId: activeLease.bucketId } : {}
      },
      env,
      onSpawnDetached
    );
  }
  return { decision: "allow" };
}
async function executeHookEvent(options) {
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? HOOK_INTERNAL_TIMEOUT_MS;
  const nowMs = options.nowMs ?? Date.now();
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const pluginRootDir = options.pluginRootDir ?? resolveHookPluginRootDir(env);
  const stateFilePath = path16.join(pluginDataDir, "quota-state.json");
  const reader = options.readStateFileAsync ?? ((p) => defaultReadStateFileAsync(p, env));
  const initialEventName = (options.eventName || options.input?.hookEventName || "").trim();
  const failOpenPayload = defaultPassThroughOutput(initialEventName);
  let timerHandle;
  const timeoutFallback = new Promise((resolve) => {
    timerHandle = setTimeout(() => resolve(failOpenPayload), timeoutMs);
    timerHandle.unref?.();
  });
  const evaluationTask = (async () => {
    const rawStateText = await reader(stateFilePath);
    const state = rawStateText ? parseQuotaStateSnapshotFast(rawStateText) : null;
    const eventName = (options.eventName || options.input.hookEventName || "").trim();
    recordHookHeartbeatBestEffort(pluginDataDir, eventName, nowMs);
    switch (eventName) {
      case "SessionStart":
        return handleSessionStart({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      case "PreInvocation":
        return handlePreInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      case "PreToolUse":
        return handlePreToolUse({
          input: options.input,
          state,
          nowMs
        });
      case "PostToolUse":
        return handlePostToolUse({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      case "PostInvocation":
        return handlePostInvocation({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      case "Stop":
        return handleStop({
          input: options.input,
          state,
          pluginDataDir,
          pluginRootDir,
          nowMs,
          env,
          onSpawnDetached: options.onSpawnDetached
        });
      default:
        return defaultPassThroughOutput(eventName);
    }
  })().catch(() => failOpenPayload);
  try {
    return await Promise.race([evaluationTask, timeoutFallback]);
  } catch {
    return failOpenPayload;
  } finally {
    if (timerHandle !== void 0) {
      clearTimeout(timerHandle);
    }
  }
}
function readStdinWithLimit(maxBytes) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    const chunks = [];
    let total = 0;
    let settled = false;
    const done = (text) => {
      if (settled) return;
      settled = true;
      resolve(text);
    };
    process.stdin.on("data", (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      total += buf.length;
      if (total > maxBytes) {
        done("");
        return;
      }
      chunks.push(buf);
    });
    process.stdin.on("end", () => {
      done(Buffer.concat(chunks).toString("utf8"));
    });
    process.stdin.on("error", () => {
      done("");
    });
  });
}
async function runCliMain() {
  const cliEventArg = (process.argv[2] ?? "").trim();
  let currentEventName = cliEventArg;
  let finalized = false;
  const finishAndExitZero = (payload) => {
    if (!finalized) {
      finalized = true;
      const effectivePayload = payload ?? defaultPassThroughOutput(currentEventName);
      let serialized = JSON.stringify(defaultPassThroughOutput(currentEventName));
      try {
        serialized = JSON.stringify(effectivePayload);
      } catch {
      }
      try {
        process.stdout.write(`${serialized}
`);
      } catch {
      }
    }
    process.exit(0);
  };
  process.on("uncaughtException", () => finishAndExitZero());
  process.on("unhandledRejection", () => finishAndExitZero());
  const hardDeadline = setTimeout(() => {
    finishAndExitZero();
  }, HOOK_INTERNAL_TIMEOUT_MS);
  hardDeadline.unref?.();
  try {
    const rawStdin = await readStdinWithLimit(MAX_STDIN_BYTES);
    let parsedInput = {};
    if (rawStdin.trim().length > 0) {
      try {
        const candidate = JSON.parse(rawStdin);
        if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
          parsedInput = candidate;
          if (!currentEventName && typeof parsedInput.hookEventName === "string") {
            currentEventName = parsedInput.hookEventName.trim();
          }
        }
      } catch {
        clearTimeout(hardDeadline);
        finishAndExitZero();
      }
    }
    const result = await executeHookEvent({
      eventName: currentEventName,
      input: parsedInput
    });
    clearTimeout(hardDeadline);
    finishAndExitZero(result);
  } catch {
    clearTimeout(hardDeadline);
    finishAndExitZero();
  }
}
var isDirectCliExecution = (() => {
  const entryArg = process.argv[1];
  if (!entryArg || /sync-detached\.[cm]?[jt]s$/i.test(entryArg)) {
    return false;
  }
  const normalize = (p) => {
    let resolved = path16.resolve(p);
    try {
      resolved = fs17.realpathSync(resolved);
    } catch {
    }
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(fileURLToPath(import.meta.url)) === normalize(entryArg);
})();
if (isDirectCliExecution) {
  void runCliMain();
}

// src/sync-detached.ts
var WORKER_MAX_LIFETIME_MS = 25e3;
var LS_RPC_TIMEOUT_MS = 350;
var SYNC_DETACHED_LOCK_STALE_MS = 6e4;
var UUID_RE2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var BUCKET_ID_RE = /^[a-z0-9][a-z0-9._-]{1,47}$/;
function resolveWorkerUserHomeDir(env) {
  return typeof env.USERPROFILE === "string" && env.USERPROFILE.trim() || os9.homedir();
}
function readExistingSnapshotFast(pluginDataDir) {
  const statePath = path17.join(pluginDataDir, "quota-state.json");
  if (!fs18.existsSync(statePath)) {
    return null;
  }
  try {
    return parseQuotaStateSnapshotFast(fs18.readFileSync(statePath, "utf8"));
  } catch {
    return null;
  }
}
function buildWorkerLsOptions(env, overrides) {
  const userHomeDir = overrides?.userHomeDir ?? resolveWorkerUserHomeDir(env);
  const appDataDir = overrides?.appDataDir ?? (typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : void 0);
  const localAppDataDir = overrides?.localAppDataDir ?? (typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim() ? env.LOCALAPPDATA.trim() : void 0);
  return {
    env,
    userHomeDir,
    ...appDataDir ? { appDataDir } : {},
    ...localAppDataDir ? { localAppDataDir } : {},
    ...overrides?.fetchImpl ? { fetchImpl: overrides.fetchImpl } : {},
    rpcTimeoutMs: LS_RPC_TIMEOUT_MS
  };
}
function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === "EPERM";
  }
}
function resolveSyncLockFilePath(pluginDataDir, mode = "sync", leaseOp = "none") {
  if (mode === "identity-probe") {
    return path17.join(pluginDataDir, "sync-detached.identity-probe.lock");
  }
  if (mode === "list-grants") {
    return path17.join(pluginDataDir, "sync-detached.list-grants.lock");
  }
  if (leaseOp !== "none") {
    return path17.join(pluginDataDir, "sync-detached.lease.lock");
  }
  return path17.join(pluginDataDir, "sync-detached.lock");
}
function tryAcquireSyncLock(lockPath, mode, nowMs = Date.now()) {
  const token = `${process.pid}-${nowMs}-${Math.random().toString(16).slice(2, 10)}`;
  const payload = JSON.stringify({ pid: process.pid, mode, acquiredAtMs: nowMs, token });
  const createExclusive = () => {
    try {
      fs18.mkdirSync(path17.dirname(lockPath), { recursive: true });
      const fd = fs18.openSync(lockPath, "wx");
      try {
        fs18.writeSync(fd, payload, 0, "utf8");
      } finally {
        fs18.closeSync(fd);
      }
      return true;
    } catch (err) {
      if (err?.code === "EEXIST") {
        return false;
      }
      return true;
    }
  };
  let acquired = createExclusive();
  if (!acquired) {
    let isStale = false;
    try {
      const raw = fs18.readFileSync(lockPath, "utf8");
      const parsed = JSON.parse(raw);
      const existingAt = typeof parsed?.acquiredAtMs === "number" && Number.isFinite(parsed.acquiredAtMs) ? parsed.acquiredAtMs : fs18.statSync(lockPath).mtimeMs;
      const existingPid = typeof parsed?.pid === "number" && Number.isInteger(parsed.pid) && parsed.pid > 0 ? parsed.pid : null;
      if (nowMs - existingAt > SYNC_DETACHED_LOCK_STALE_MS) {
        isStale = true;
      } else if (existingPid !== null && existingPid !== process.pid && !isProcessAlive(existingPid)) {
        isStale = true;
      }
    } catch {
      try {
        const st = fs18.statSync(lockPath);
        if (nowMs - st.mtimeMs > SYNC_DETACHED_LOCK_STALE_MS) {
          isStale = true;
        }
      } catch {
        isStale = true;
      }
    }
    if (isStale) {
      try {
        fs18.unlinkSync(lockPath);
      } catch {
      }
      acquired = createExclusive();
    }
  }
  return {
    acquired,
    lockPath,
    release: () => {
      if (!acquired) return;
      try {
        const current = fs18.readFileSync(lockPath, "utf8");
        if (current.includes(token)) {
          fs18.unlinkSync(lockPath);
        }
      } catch {
      }
    }
  };
}
function mapWorkloadArg(arg) {
  if (arg === "heavy_swarm") return "heavy_swarm";
  if (arg === "heavy_goal") return "heavy_goal";
  return "interactive";
}
function buildRuntimeLeaseAction(params) {
  const op = params.leaseOp ?? "none";
  if (op === "none") {
    return { op: "none" };
  }
  const cleanLeaseId = typeof params.leaseId === "string" && UUID_RE2.test(params.leaseId.trim()) ? params.leaseId.trim() : void 0;
  const cleanBucketId = typeof params.bucketId === "string" && BUCKET_ID_RE.test(params.bucketId.trim()) ? params.bucketId.trim() : void 0;
  if (op === "release") {
    return {
      op: "release",
      ...cleanLeaseId ? { leaseId: cleanLeaseId } : {},
      ...cleanBucketId ? { bucketId: cleanBucketId } : {}
    };
  }
  return {
    op,
    workloadKind: mapWorkloadArg(params.workload),
    ...cleanLeaseId ? { leaseId: cleanLeaseId } : {},
    ...cleanBucketId ? { bucketId: cleanBucketId } : {}
  };
}
function parseDetachedCliArgs(argv) {
  if (argv[0] === "--action") {
    return {
      kind: "action",
      actionArgs: argv.slice(1)
    };
  }
  let mode = "sync";
  let leaseOp = "none";
  let workload;
  let leaseId;
  let bucketId;
  let transcriptPath;
  let conversationId;
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i] ?? "";
    const nextVal = () => {
      i += 1;
      return (argv[i] ?? "").trim();
    };
    if (token === "--mode") {
      const v = nextVal();
      if (v === "identity-probe" || v === "list-grants" || v === "sync") {
        mode = v;
      }
    } else if (token === "--lease-op") {
      const v = nextVal();
      if (v === "none" || v === "acquire" || v === "renew" || v === "release") {
        leaseOp = v;
      }
    } else if (token === "--workload") {
      const v = nextVal();
      if (v === "heavy_swarm" || v === "heavy_goal" || v === "standard") {
        workload = v;
      } else if (v === "interactive") {
        workload = "standard";
      }
    } else if (token === "--lease-id") {
      const v = nextVal();
      if (v) leaseId = v;
    } else if (token === "--bucket-id") {
      const v = nextVal();
      if (v) bucketId = v;
    } else if (token === "--transcript") {
      const v = nextVal();
      if (v) transcriptPath = v;
    } else if (token === "--conversation-id") {
      const v = nextVal();
      if (v) conversationId = v;
    } else if (!token.startsWith("--")) {
      positionals.push(token);
    }
  }
  if (!transcriptPath && positionals[0]) {
    transcriptPath = positionals[0];
  }
  if (!conversationId && positionals[1]) {
    conversationId = positionals[1];
  }
  return {
    kind: "worker",
    mode,
    leaseOp,
    ...workload ? { workload } : {},
    ...leaseId ? { leaseId } : {},
    ...bucketId ? { bucketId } : {},
    ...transcriptPath ? { transcriptPath } : {},
    ...conversationId ? { conversationId } : {}
  };
}
async function identityProbeOnly(options = {}) {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const configPath = path17.join(pluginDataDir, "config.json");
  const statePath = path17.join(pluginDataDir, "quota-state.json");
  const existing = readExistingSnapshotFast(pluginDataDir);
  if (!fs18.existsSync(configPath)) {
    return {
      ok: true,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "not_enrolled"
    };
  }
  let config;
  try {
    config = LocalConfigSchema.parse(JSON.parse(fs18.readFileSync(configPath, "utf8")));
  } catch {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "config_invalid"
    };
  }
  if (!config.familyId || !config.hubApiBaseUrl) {
    return {
      ok: true,
      mode: "local_only",
      recovered: false,
      networkProbed: false,
      status: "not_enrolled"
    };
  }
  const lsOpts = buildWorkerLsOptions(env, {
    userHomeDir: options.userHomeDir,
    appDataDir: options.appDataDir,
    localAppDataDir: options.localAppDataDir,
    fetchImpl: options.fetchImpl
  });
  const conn = await discoverLocalLanguageServer(lsOpts);
  if (!conn) {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "ls_offline"
    };
  }
  const vault = options.vaultProvider ?? getDefaultVaultProvider();
  const secrets = vault.loadFamilyVault(config.familyId);
  if (!secrets) {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: false,
      status: "vault_missing"
    };
  }
  const derived = await deriveSubkeysFromMasterKey(secrets.kMasterRaw, config.familyId);
  const edPriv = await importEd25519PrivateKeyFromPkcs8(secrets.ed25519PrivateKeyPkcs8);
  derived.zeroizeMasterKey();
  secrets.kMasterRaw.fill(0);
  secrets.ed25519PrivateKeyPkcs8.fill(0);
  const userStatus = await getUserStatusAndBlindIdentity(conn, {
    kBlind: derived.kBlind,
    personalAccountBlindIds: config.personalAccountBlindIds,
    lsOptions: lsOpts
  });
  const persistSnapshotMode = (nextMode, activeBlindId) => {
    if (!existing) return;
    const nextSnap = {
      ...existing,
      updatedAtMs: nowMs,
      lsVersion: conn.lsVersion ?? existing.lsVersion,
      mode: nextMode,
      activeAccountBlindId: nextMode === "personal_bypass" ? null : activeBlindId,
      confirmedAccountFingerprint: userStatus.storageConfirmedFingerprint,
      storageUnverified: userStatus.storageUnverified
    };
    atomicWriteFileSync2(statePath, JSON.stringify(nextSnap, null, 2));
  };
  if (!userStatus.signedIn || !userStatus.accountBlindId) {
    if (existing && existing.mode !== "signed_out") {
      persistSnapshotMode("signed_out", null);
    }
    return {
      ok: true,
      mode: "signed_out",
      recovered: false,
      networkProbed: false,
      status: "signed_out"
    };
  }
  if (userStatus.isPreRegisteredPersonalBypass) {
    if (existing && existing.mode !== "personal_bypass") {
      persistSnapshotMode("personal_bypass", null);
    }
    return {
      ok: true,
      mode: "personal_bypass",
      recovered: false,
      networkProbed: false,
      accountMatched: false,
      status: "still_personal_bypass"
    };
  }
  const normalizedBlind = userStatus.accountBlindId.toLowerCase();
  const knownFamilySet = new Set(config.knownFamilyAccountBlindIds.map((id) => id.toLowerCase()));
  const wasBypassOrOffline = !existing || existing.mode === "personal_bypass" || existing.mode === "signed_out" || existing.mode === "local_only";
  if (knownFamilySet.has(normalizedBlind)) {
    const nextMode = existing?.mode === "restricted_family" ? "restricted_family" : "authorized_family";
    persistSnapshotMode(nextMode, normalizedBlind);
    if (wasBypassOrOffline && options.triggerSyncOnRecover !== false) {
      await runDetachedSync({
        pluginDataDir,
        localAppDataDir: options.localAppDataDir,
        userHomeDir: options.userHomeDir,
        appDataDir: options.appDataDir,
        vaultProvider: options.vaultProvider,
        fetchImpl: options.fetchImpl,
        allowLocalhostHttp: options.allowLocalhostHttp,
        leaseAction: { op: "none" }
      }).catch(() => {
      });
    }
    return {
      ok: true,
      mode: nextMode,
      recovered: wasBypassOrOffline,
      networkProbed: false,
      accountMatched: true,
      status: wasBypassOrOffline ? "recovered_known_family" : "already_family"
    };
  }
  const effectiveEnv = options.localAppDataDir ? { ...env, LOCALAPPDATA: options.localAppDataDir } : env;
  const syncCtx = {
    hubApiBaseUrl: config.hubApiBaseUrl,
    familyId: config.familyId,
    deviceId: config.deviceId,
    ed25519PrivateKey: edPriv,
    kE2ee: derived.kE2ee,
    auditFilePath: resolveDefaultOutboundAuditLogPath(effectiveEnv),
    allowLocalhostHttp: options.allowLocalhostHttp,
    fetchImpl: options.fetchImpl,
    clockOffsetMs: config.clockOffsetMs,
    proxyUrl: config.proxyUrl,
    onClockOffsetUpdated: (nextOffsetMs) => {
      if (config.clockOffsetMs !== nextOffsetMs) {
        config = LocalConfigSchema.parse({ ...config, clockOffsetMs: nextOffsetMs });
        atomicWriteFileSync2(configPath, JSON.stringify(config, null, 2));
      }
    }
  };
  try {
    const probeRes = await sendAgentIdentityProbe({
      ctx: syncCtx,
      accountBlindId: normalizedBlind,
      nowMs
    });
    if (probeRes.response) {
      if (!probeRes.response.accountMatched) {
        const nextPersonal = Array.from(
          /* @__PURE__ */ new Set([...config.personalAccountBlindIds, normalizedBlind])
        ).slice(0, 32);
        config = LocalConfigSchema.parse({
          ...config,
          personalAccountBlindIds: nextPersonal
        });
        atomicWriteFileSync2(configPath, JSON.stringify(config, null, 2));
        persistSnapshotMode("personal_bypass", null);
        return {
          ok: true,
          mode: "personal_bypass",
          recovered: false,
          networkProbed: true,
          accountMatched: false,
          status: "classified_personal_bypass"
        };
      }
      const nextKnown = Array.from(
        /* @__PURE__ */ new Set([...config.knownFamilyAccountBlindIds, normalizedBlind])
      ).slice(0, 16);
      config = LocalConfigSchema.parse({
        ...config,
        knownFamilyAccountBlindIds: nextKnown
      });
      atomicWriteFileSync2(configPath, JSON.stringify(config, null, 2));
      const nextMode = probeRes.response.accessPolicy === "restricted" ? "restricted_family" : "authorized_family";
      persistSnapshotMode(nextMode, normalizedBlind);
      if (wasBypassOrOffline && nextMode === "authorized_family" && options.triggerSyncOnRecover !== false) {
        await runDetachedSync({
          pluginDataDir,
          localAppDataDir: options.localAppDataDir,
          userHomeDir: options.userHomeDir,
          appDataDir: options.appDataDir,
          vaultProvider: options.vaultProvider,
          fetchImpl: options.fetchImpl,
          allowLocalhostHttp: options.allowLocalhostHttp,
          leaseAction: { op: "none" }
        }).catch(() => {
        });
      }
      return {
        ok: true,
        mode: nextMode,
        recovered: wasBypassOrOffline,
        networkProbed: true,
        accountMatched: true,
        status: wasBypassOrOffline ? "recovered_via_probe" : "confirmed_family"
      };
    }
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: true,
      status: probeRes.notSupported404 ? "probe_not_supported" : "probe_empty"
    };
  } catch {
    return {
      ok: false,
      mode: existing?.mode ?? "local_only",
      recovered: false,
      networkProbed: true,
      status: "probe_network_error"
    };
  }
}
async function refreshLocalAccountProfileFromLs(pluginDataDir, env, nowMs = Date.now()) {
  try {
    const lsOpts = buildWorkerLsOptions(env);
    const conn = await discoverLocalLanguageServer(lsOpts);
    if (!conn) {
      return false;
    }
    let email = null;
    let displayName = null;
    const status = await getUserStatusAndBlindIdentity(conn, {
      lsOptions: lsOpts,
      onLocalIdentityResolved: (identity) => {
        email = identity.email;
        displayName = identity.displayName;
      }
    });
    if (!status.signedIn || !email) {
      return false;
    }
    const safeToRecord = canRecordQuota({
      pendingSwitch: false,
      lsAccountBlindId: status.localIdentityFingerprint,
      confirmedStorageAccountBlindId: status.storageConfirmedFingerprint
    });
    if (!safeToRecord) {
      return false;
    }
    const existing = readExistingSnapshotFast(pluginDataDir);
    const mode = existing?.mode ?? "local_only";
    const buckets = await retrieveUserQuotaSummary(conn, { ...lsOpts, nowMs });
    upsertLocalAccountProfile(
      path17.join(pluginDataDir, "account-profiles.json"),
      {
        email,
        displayName,
        planTier: status.credits.userTierName ?? status.credits.userTierId ?? "",
        isFamilyAccount: mode === "authorized_family" || mode === "restricted_family",
        mode,
        needsRelogin: false,
        buckets: buckets.map((b) => ({
          bucketId: b.bucketId,
          window: b.window,
          remainingPpm: b.remainingPpm,
          resetAtMs: b.resetAtMs
        }))
      },
      nowMs
    );
    return true;
  } catch {
    return false;
  }
}
async function discoverLocalLanguageServer2(env) {
  const envAddr = env.ANTIGRAVITY_LS_ADDRESS?.trim();
  const envCsrf = env.ANTIGRAVITY_CSRF_TOKEN?.trim();
  if (envAddr && envCsrf) {
    const baseUrl = /^https?:\/\//i.test(envAddr) ? envAddr : `http://${envAddr}`;
    return {
      baseUrl: baseUrl.replace(/\/+$/, ""),
      csrfToken: envCsrf,
      lsVersion: null
    };
  }
  const home = typeof env.USERPROFILE === "string" && env.USERPROFILE.trim() || os9.homedir();
  const daemonDir = path17.join(home, ".gemini", "antigravity", "daemon");
  if (!fs18.existsSync(daemonDir)) {
    return null;
  }
  const entries = [];
  try {
    for (const name of fs18.readdirSync(daemonDir)) {
      if (!/^hub_\d+\.json$/i.test(name)) continue;
      const fullPath = path17.join(daemonDir, name);
      try {
        const st = fs18.statSync(fullPath);
        if (st.isFile() && st.size <= 16 * 1024) {
          entries.push({ fullPath, mtimeMs: st.mtimeMs });
        }
      } catch {
      }
    }
  } catch {
    return null;
  }
  entries.sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const item of entries) {
    try {
      const parsed = JSON.parse(fs18.readFileSync(item.fullPath, "utf8"));
      if (typeof parsed.pid !== "number" || typeof parsed.httpPort !== "number" || parsed.httpPort <= 0 || parsed.httpPort > 65535 || typeof parsed.csrfToken !== "string" || !parsed.csrfToken.trim()) {
        continue;
      }
      if (!isProcessAlive(parsed.pid)) {
        continue;
      }
      const baseUrl = `http://127.0.0.1:${parsed.httpPort}`;
      const healthRes = await fetch(`${baseUrl}/healthz`, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(200)
      }).catch(() => null);
      if (healthRes && healthRes.ok) {
        return {
          baseUrl,
          csrfToken: parsed.csrfToken.trim(),
          lsVersion: typeof parsed.lsVersion === "string" ? parsed.lsVersion : null
        };
      }
    } catch {
    }
  }
  return null;
}
async function defaultLoadCoreRuntime() {
  return { runDetachedSync };
}
async function runFallbackLocalQuotaRefresh(pluginDataDir, env, conversationId) {
  const statePath = path17.join(pluginDataDir, "quota-state.json");
  const existing = readExistingSnapshotFast(pluginDataDir);
  if (existing?.mode === "personal_bypass") {
    return { mode: "fallback_bypass_skip" };
  }
  const ls = await discoverLocalLanguageServer2(env);
  if (!ls) {
    return { mode: "fallback_noop" };
  }
  const quotaRes = await fetch(
    `${ls.baseUrl}/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-codeium-csrf-token": ls.csrfToken
      },
      body: "{}",
      redirect: "error",
      signal: AbortSignal.timeout(LS_RPC_TIMEOUT_MS)
    }
  ).catch(() => null);
  if (!quotaRes || !quotaRes.ok) {
    return { mode: "fallback_noop" };
  }
  const rawJson = await quotaRes.json().catch(() => null);
  if (!rawJson) {
    return { mode: "fallback_noop" };
  }
  const nowMs = Date.now();
  const buckets = normalizeOfficialQuotaBuckets2(rawJson, nowMs);
  const nextSnapshot = existing ? {
    ...existing,
    updatedAtMs: nowMs,
    quotaUpdatedAtMs: nowMs,
    lsVersion: ls.lsVersion ?? existing.lsVersion,
    buckets: buckets.length > 0 ? buckets : existing.buckets
  } : {
    schemaVersion: 2,
    locale: "zh-CN",
    updatedAtMs: nowMs,
    quotaUpdatedAtMs: nowMs,
    lsVersion: ls.lsVersion,
    mode: "local_only",
    activeAccountBlindId: null,
    confirmedAccountFingerprint: null,
    pendingSwitch: false,
    zeroCreditBurnEnabled: true,
    economyAutopilotEnabled: false,
    economyAutoActivateBelowPpm: 15e4,
    economyTargetModel: "gemini-2.5-pro",
    swarmPreflightMinRemainingPpm: 2e5,
    softWarn80Ppm: 8e5,
    sprintWarn95Ppm: 95e4,
    hardBlock100Ppm: 1e6,
    runawayLoopHardCapPpm: 105e4,
    composerHudEnabled: true,
    composerLocalStatsEnabled: true,
    composerCoexistCompact: true,
    sidebarAccountSwitcherEnabled: true,
    votePopupEnabled: true,
    credits: null,
    buckets,
    myBucketBudgets: [],
    peerActiveLeases: []
  };
  atomicWriteFileSync2(statePath, JSON.stringify(nextSnapshot, null, 2));
  try {
    const telemetry = collectLocalSessionTelemetry({
      conversationId: conversationId ?? null,
      userHomeDir: resolveWorkerUserHomeDir(env),
      nowMs
    });
    if (telemetry) {
      saveLocalSessionTelemetry(pluginDataDir, telemetry);
    }
  } catch {
  }
  await refreshLocalAccountProfileFromLs(pluginDataDir, env, nowMs);
  return { mode: "fallback_ls_updated" };
}
async function executeDetachedSyncWorker(options = {}) {
  const env = options.env ?? process.env;
  const nowMs = options.nowMs ?? Date.now();
  const mode = options.mode ?? "sync";
  const leaseOp = options.leaseOp ?? "none";
  const pluginDataDir = options.pluginDataDir ?? resolveHookPluginDataDir(env);
  const localAppDataDir = options.localAppDataDir ?? (typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim() ? env.LOCALAPPDATA.trim() : void 0);
  const userHomeDir = options.userHomeDir ?? resolveWorkerUserHomeDir(env);
  const appDataDir = options.appDataDir ?? (typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : void 0);
  const lockPath = resolveSyncLockFilePath(pluginDataDir, mode, leaseOp);
  const lock = tryAcquireSyncLock(lockPath, mode, nowMs);
  if (!lock.acquired) {
    return { delegatedToCore: false, status: "skipped_locked" };
  }
  try {
    if (mode === "identity-probe") {
      const res = await identityProbeOnly({
        pluginDataDir,
        localAppDataDir,
        userHomeDir,
        appDataDir,
        env,
        vaultProvider: options.vaultProvider,
        fetchImpl: options.fetchImpl,
        allowLocalhostHttp: options.allowLocalhostHttp,
        nowMs,
        triggerSyncOnRecover: options.triggerSyncOnRecover
      });
      return { delegatedToCore: true, status: res.status };
    }
    if (mode === "list-grants") {
      const runtime = new FamilyControlRuntime({
        pluginDataDir,
        localAppDataDir,
        userHomeDir,
        appDataDir,
        env,
        vaultProvider: options.vaultProvider,
        fetchImpl: options.fetchImpl,
        allowLocalhostHttp: options.allowLocalhostHttp,
        enableRealtimeWs: false
      });
      try {
        const grants = await runtime.listGrantsDecrypted();
        atomicWriteFileSync2(
          path17.join(pluginDataDir, "local-grants-view.json"),
          JSON.stringify({ updatedAtMs: nowMs, grants }, null, 2)
        );
        return {
          delegatedToCore: true,
          status: "list_grants_completed",
          grantCount: grants.length
        };
      } finally {
        runtime.close();
      }
    }
    const leaseAction = buildRuntimeLeaseAction({
      leaseOp,
      workload: options.workload,
      leaseId: options.leaseId,
      bucketId: options.bucketId
    });
    const loader = options.coreRuntimeLoader ?? defaultLoadCoreRuntime;
    const coreMod = await loader();
    if (coreMod && typeof coreMod.runDetachedSync === "function") {
      await coreMod.runDetachedSync({
        pluginDataDir,
        ...localAppDataDir ? { localAppDataDir } : {},
        ...userHomeDir !== os9.homedir() ? { userHomeDir } : {},
        ...appDataDir ? { appDataDir } : {},
        ...options.transcriptPath ? { transcriptPath: options.transcriptPath } : {},
        ...options.conversationId ? { conversationId: options.conversationId } : {},
        leaseAction
      });
      return { delegatedToCore: true, status: "core_sync_completed" };
    }
    const fb = await runFallbackLocalQuotaRefresh(pluginDataDir, env, options.conversationId);
    return { delegatedToCore: false, status: fb.mode };
  } catch {
    return { delegatedToCore: false, status: "swallowed_error" };
  } finally {
    lock.release();
  }
}
async function executeDetachedAction(actionArgs, env = process.env) {
  const action = (actionArgs[0] ?? "").trim();
  const pluginDataDir = resolveHookPluginDataDir(env);
  const userHomeDir = resolveWorkerUserHomeDir(env);
  const appDataDir = typeof env.APPDATA === "string" && env.APPDATA.trim() ? env.APPDATA.trim() : void 0;
  const localAppDataDir = typeof env.LOCALAPPDATA === "string" && env.LOCALAPPDATA.trim() ? env.LOCALAPPDATA.trim() : void 0;
  const profilesPath = path17.join(pluginDataDir, "account-profiles.json");
  if (action === "refresh-telemetry") {
    const conversationId = (actionArgs[1] ?? "").trim() || null;
    const nowMs = Date.now();
    const telemetry = collectLocalSessionTelemetry({
      conversationId,
      userHomeDir,
      nowMs
    });
    if (telemetry) {
      saveLocalSessionTelemetry(pluginDataDir, telemetry);
    }
    const profileUpdated = await refreshLocalAccountProfileFromLs(pluginDataDir, env, nowMs);
    return {
      ok: Boolean(telemetry),
      conversationCount: telemetry?.byConversation ? Object.keys(telemetry.byConversation).length : 0,
      profileUpdated
    };
  }
  if (action === "switch-preflight") {
    const lsOpts = buildWorkerLsOptions(env);
    const conn = await discoverLocalLanguageServer(lsOpts);
    const existing = readExistingSnapshotFast(pluginDataDir);
    const locale = existing?.locale === "en" ? "en" : "zh-CN";
    const targetMode = actionArgs[1] === "personal" ? "personal" : "family";
    const result = await checkWindowsAccountSwitchSafety({
      conn,
      lsOptions: lsOpts,
      peerActiveLeases: existing?.peerActiveLeases,
      targetMode,
      storageUnverified: existing?.storageUnverified ?? false,
      locale
    });
    const payload = { ...result, checkedAtMs: Date.now() };
    atomicWriteFileSync2(
      path17.join(pluginDataDir, "switch-preflight.json"),
      JSON.stringify(payload, null, 2)
    );
    return { ok: true, ...payload };
  }
  if (action === "set-account-alias") {
    const profileKey = (actionArgs[1] ?? "").trim();
    if (!profileKey) {
      return { ok: false, error: "profileKey is required" };
    }
    const alias = actionArgs.slice(2).join(" ");
    const store = setLocalAccountAlias(profilesPath, profileKey, alias);
    return {
      ok: true,
      profileKey: profileKey.toLowerCase(),
      activeProfileKey: store.activeProfileKey,
      count: store.profiles.length
    };
  }
  if (action === "remove-account-profile") {
    const profileKey = (actionArgs[1] ?? "").trim();
    if (!profileKey) {
      return { ok: false, error: "profileKey is required" };
    }
    const force = actionArgs[2] === "--force";
    const store = removeLocalAccountProfile(profilesPath, profileKey, { force });
    return {
      ok: true,
      profileKey: profileKey.toLowerCase(),
      activeProfileKey: store.activeProfileKey,
      count: store.profiles.length
    };
  }
  if (action === "vote-grant") {
    const grantId = actionArgs[1] ?? "";
    const vote = actionArgs[2] === "reject" ? "reject" : "approve";
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
      enableRealtimeWs: false
    });
    try {
      return await runtime.voteOnGrant({ grantId, vote });
    } finally {
      runtime.close();
    }
  }
  if (action === "request-grant") {
    const bucketId = actionArgs[1] ?? "3p-5h";
    const extraPpm = Number.parseInt(actionArgs[2] ?? "200000", 10) || 2e5;
    const reason = actionArgs[3] ? actionArgs.slice(3).join(" ").slice(0, 200) : void 0;
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
      enableRealtimeWs: false
    });
    try {
      return await runtime.requestQuotaOverride({ bucketId, extraPpm, reason });
    } finally {
      runtime.close();
    }
  }
  if (action === "list-grants") {
    const runtime = new FamilyControlRuntime({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env,
      enableRealtimeWs: false
    });
    try {
      const grants = await runtime.listGrantsDecrypted();
      atomicWriteFileSync2(
        path17.join(pluginDataDir, "local-grants-view.json"),
        JSON.stringify({ updatedAtMs: Date.now(), grants }, null, 2)
      );
      return { ok: true, count: grants.length };
    } finally {
      runtime.close();
    }
  }
  if (action === "identity-probe") {
    const res = await identityProbeOnly({
      pluginDataDir,
      localAppDataDir,
      userHomeDir,
      appDataDir,
      env
    });
    return { ...res };
  }
  return { ok: false, error: `unknown_action:${action}` };
}
var isDirectCliExecution2 = (() => {
  const entryArg = process.argv[1];
  if (!entryArg) {
    return false;
  }
  const normalize = (p) => {
    let resolved = path17.resolve(p);
    try {
      resolved = fs18.realpathSync(resolved);
    } catch {
    }
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(fileURLToPath2(import.meta.url)) === normalize(entryArg);
})();
if (isDirectCliExecution2) {
  const safetyTimer = setTimeout(() => {
    process.exit(0);
  }, WORKER_MAX_LIFETIME_MS);
  safetyTimer.unref?.();
  const parsed = parseDetachedCliArgs(process.argv.slice(2));
  try {
    if (parsed.kind === "action") {
      const result = await executeDetachedAction(parsed.actionArgs ?? [], process.env);
      process.stdout.write(JSON.stringify(result) + "\n");
    } else {
      await executeDetachedSyncWorker({
        mode: parsed.mode,
        leaseOp: parsed.leaseOp,
        workload: parsed.workload,
        leaseId: parsed.leaseId,
        bucketId: parsed.bucketId,
        transcriptPath: parsed.transcriptPath,
        conversationId: parsed.conversationId
      });
    }
  } catch (err) {
    if (parsed.kind === "action") {
      process.stdout.write(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "action_failed" }) + "\n"
      );
    }
  } finally {
    clearTimeout(safetyTimer);
    process.exitCode = 0;
  }
}
export {
  SYNC_DETACHED_LOCK_STALE_MS,
  buildRuntimeLeaseAction,
  executeDetachedAction,
  executeDetachedSyncWorker,
  identityProbeOnly,
  parseDetachedCliArgs,
  resolveSyncLockFilePath
};
