# `baobabmail` — Official Python SDK

Zero-dependency Python 3.9+ SDK for **[Baobab Mail](https://baobabmail.dev)**.

## Install

```bash
pip install --extra-index-url https://baobabmail.dev/pypi/ baobabmail
# or direct wheel URL:
pip install https://baobabmail.dev/sdk/baobabmail-1.1.0-py3-none-any.whl
```

## Quick Start

```python
import os
from baobabmail import BaobabMail

mail = BaobabMail(os.environ["BAOBAB_MAIL_API_KEY"])

mail.emails.send(
    from_email="Acme <hello@yourdomain.com>",
    to="customer@example.com",
    subject="Welcome to Acme!",
    html="<h1>Welcome aboard</h1><p>Sent via Baobab Mail.</p>",
)

mail.events.track(
    email="customer@example.com",
    event_name="user.signed_up",
    attributes={"first_name": "Tinashe", "plan": "free"},
)
```

Full API reference: https://baobabmail.dev/docs
