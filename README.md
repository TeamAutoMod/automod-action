# AutoMod GitHub Action

Keep your Discord server's AutoMod settings in a repository, send messages on releases and run
automations from workflows. Uses the [AutoMod API](https://automod.xyz/developers/docs/github-action).

## Settings as code

`automod.json` lists the values each module should have. Fields you leave out stay as they are;
`null` removes a field. Module names and fields are the same as in the API reference.

```json
{
  "levels": { "enabled": true },
  "welcome": { "enabled": true, "channel_id": "123456789012345678" }
}
```

```yaml
on:
  push:
    branches: [main]
    paths: [automod.json]
  pull_request:
    paths: [automod.json]

jobs:
  automod:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: TeamAutoMod/automod-action@v1
        with:
          token: ${{ secrets.AUTOMOD_API_KEY }}
          dry-run: ${{ github.event_name == 'pull_request' }}
```

Pull requests show the planned changes in the job summary; pushes to `main` apply them. A change
made in the dashboard after the action read the settings is never overwritten: that module fails
and the next run picks it up. Needs Premium and a key with the write scopes of the modules.

## Messages and automations

```yaml
- uses: TeamAutoMod/automod-action@v1
  with:
    token: ${{ secrets.AUTOMOD_API_KEY }}
    command: send-message
    channel-id: "123456789012345678"
    message: "Version ${{ github.ref_name }} is out."

- uses: TeamAutoMod/automod-action@v1
  with:
    token: ${{ secrets.AUTOMOD_API_KEY }}
    command: run-automation
    automation-id: your-automation-id
    body: '{"version": "${{ github.ref_name }}"}'
```

Both need Pro and the scopes `messages:send` or `automations:trigger`. `message` also takes a
message copied as JSON from the Message Studio.

## Inputs

| Input | For | Default |
|---|---|---|
| `token` | API key, from a secret | required |
| `command` | `apply-settings`, `send-message`, `run-automation`, `check` | `apply-settings` |
| `file` | settings file | `automod.json` |
| `dry-run` | only show changes | `false` |
| `channel-id`, `message` | `send-message` | |
| `automation-id`, `body` | `run-automation` | |

Outputs: `guild-id`, `changed`, `message-url`, `status`.
