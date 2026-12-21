from lxml import etree, html


def main() -> None:
    key = "s0123456789abcdef-0"
    print(f"libxml2 {'.'.join(map(str, etree.LIBXML_VERSION))}")
    for tag in ("textarea", "TEXTAREA", "title", "TITLE", "script", "style", "div"):
        markup = (
            f'<{tag}><spira-slot id="{key}">wait</spira-slot></{tag}>'
            f'<template data-spira-slot="{key}">ready</template>'
        )
        root = html.document_fromstring(markup)
        count = len(root.xpath("//spira-slot[@id=$key]", key=key))
        parent = root.xpath(f"//{tag.lower()}")[0]
        literal = "<spira-slot" in (parent.text or "")
        assert count == int(tag == "div")
        assert literal == (tag != "div")
        print(f"{tag} slots={count} literal={literal}")


if __name__ == "__main__":
    main()
