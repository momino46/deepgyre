# DeepGyre API clients

Official Python and JavaScript clients for the [DeepGyre](https://deepgyre.com/) API: on-chain analytics, wallet labels, token flows and market metrics.

Each client is a single file with no dependencies. Endpoints, limits and response formats are in the [API documentation](https://deepgyre.com/api-docs).

## Python (3.9+)

```sh
pip install git+https://github.com/momino46/deepgyre
```

```python
from deepgyre import DeepGyre

dg = DeepGyre()
print(dg.health()["status"])

for p in dg.protocol_revenue(limit=10)["protocols"][:5]:
    print(p["name"], p.get("fees_30d"))
```

## JavaScript (Node 18+ or the browser)

```sh
npm install github:momino46/deepgyre
```

```js
import { DeepGyre } from 'deepgyre';

const dg = new DeepGyre();
console.log((await dg.health()).status);
```

## API key

The calls above need no key. The `data_*` / `data*` methods need a developer API key, which you create in your account on [plans that include it](https://deepgyre.com/pricing). Read it from the environment and never commit it:

```python
import os
dg = DeepGyre(api_key=os.environ["DEEPGYRE_API_KEY"])
dg.data_smart_money(limit=20)
```

## What the client does with the data

- `available: false` is passed through as it is. It means "could not be computed", never zero.
- A 429 answer is retried after `Retry-After`.
- Nothing is cached on your side.

## بالعربية

عميلا Python وJavaScript الرسميان لواجهة [DeepGyre](https://deepgyre.com/ar) البرمجية: تحليلات البلوكشين، وأسماء المحافظ، وتدفقات العملات، ومؤشرات السوق.

كل عميل ملف واحد بلا اعتماديات. طريقة التثبيت والمثال أعلاه، والتفاصيل في [توثيق الواجهة](https://deepgyre.com/api-docs).

- الأمثلة الأولى لا تحتاج مفتاحاً. الدوال التي تبدأ بـ `data` تحتاج مفتاح مطوّر تنشئه من حسابك في [الخطط التي تتضمنه](https://deepgyre.com/pricing).
- لا تضع مفتاحك داخل الكود.
- القيمة `available: false` تعني أن الرقم لم يُحسب، ولا تعني صفراً.

## License

[MIT](LICENSE)
