# Security Policy

## Reporting a Vulnerability

Do not open a public GitHub issue for security vulnerabilities or leaked API keys.
Report security findings privately to [security@maikers.com](mailto:security@maikers.com) or via GitHub Security Advisories.

## Key Hygiene

- Personal Fogless API keys (`fgl_...`) grant access to your wallet quota. Never commit them to source control.
- This SDK never logs or interpolates `Authorization` headers in thrown error messages.
