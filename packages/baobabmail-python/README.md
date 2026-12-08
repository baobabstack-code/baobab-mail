# `baobabmail` — Official Python SDK

Zero-dependency Python 3.9+ SDK for **[Baobab Mail](https://baobabmail.dev)**.

## Install

```bash
pip install baobabmail
```

## Quick Start

```python
import os
from baobabmail import BaobabMail

mail = BaobabMail(os.environ["BAOBAB_MAIL_API_KEY"])

res = mail.emails.send(
    from_email="Acme <hello@yourdomain.com>",
    to="customer@example.com",
    subject="Welcome to Acme!",
    html="<h1>Welcome aboard</h1><p>Sent via Baobab Mail.</p>",
)
print(res)
```

Full API reference: https://baobabmail.dev/docs
