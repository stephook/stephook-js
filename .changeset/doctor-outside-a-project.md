---
'@stephook/cli': patch
---

`stephook doctor` no longer searches every file under the folder it runs in when that folder is not a project, which could take very long in a home folder and looked like a hang. With no config file and no git repository it says so instead. It prints each line as soon as it is known, and warns when it could not check your source for site keys.
