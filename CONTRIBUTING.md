# Contributing

Thanks for helping improve Active Sessions Manager.

## Reporting bugs and requesting features

Open a GitHub issue. For bugs, include:

- IdentityIQ version, Tomcat version and Java version
- Plugin version
- Steps to reproduce, and what you expected instead
- Relevant lines from the IIQ and Tomcat logs (remove usernames and other sensitive data first)

## Development setup

You need a JDK (17 or 21), Apache Ant 1.10+ and an exploded IdentityIQ 9.0 (or 8.4 / 8.5) webapp to compile against. See [Requirements](README.md#requirements) and [Build](README.md#build-ant-project).

```
ant clean package                  # IdentityIQ 9.0
ant -Diiq.line=8 clean package     # IdentityIQ 8.4 / 8.5
```

Write code against `jakarta.*`; the 8.x build converts it to `javax.*` automatically.

Set `iiq.home` and `tomcat.lib` in a local `user.build.properties` (gitignored), not in `build.properties`. Install the built zip through IdentityIQ Plugin Management to test.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Keep each pull request focused on one change.
3. Follow the existing style. `.editorconfig` sets the basics (UTF-8, LF, 4-space indent).
4. Test the change in a real IdentityIQ instance and say how you tested it in the PR description.
5. If the change affects behaviour, rights or install steps, update the README and `docs/`.
6. Do not commit build output, built zips, credentials, or customer data.

If you bump the version, update it in both `manifest.xml` and `build.properties`, and add a line to the README version history.

## Security issues

Do not open a public issue for a vulnerability. Contact the maintainer privately through GitHub instead.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
