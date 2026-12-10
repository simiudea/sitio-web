#!/usr/bin/env python3
"""Genera i18n/en-<area>.js a partir de i18n/fuentes/<area>.tsv (español<TAB>inglés).

Uso: python3 i18n/fuentes/construir.py            (todas las áreas)
Las claves con {0}, {1}… son patrones; se ordenan de la más específica a la más general."""
import json, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
SALIDA = os.path.dirname(AQUI)


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


def leer(ruta):
    fijos, patrones, vistos = {}, [], {}
    for n, linea in enumerate(open(ruta, encoding="utf-8"), 1):
        linea = linea.rstrip("\n")
        if not linea.strip() or linea.lstrip().startswith("#"):
            continue
        if "\t" not in linea:
            sys.exit(f"{ruta}:{n}: falta el tabulador entre español e inglés")
        es, en = linea.split("\t", 1)
        es, en = norm(es), en.strip()
        if not es or not en:
            sys.exit(f"{ruta}:{n}: línea incompleta")
        if es in vistos and vistos[es] != en:
            print(f"aviso {os.path.basename(ruta)}:{n}: «{es[:60]}» repetida con otra traducción (gana la última)")
        vistos[es] = en
        if re.search(r"\{\d\}", es):
            if sorted(re.findall(r"\{\d\}", es)) != sorted(set(re.findall(r"\{\d\}", en))) and not set(re.findall(r"\{\d\}", en)) <= set(re.findall(r"\{\d\}", es)):
                sys.exit(f"{ruta}:{n}: los marcadores {{n}} no coinciden")
            patrones = [p for p in patrones if p[0] != es] + [(es, en)]
        else:
            fijos[es] = en
    patrones.sort(key=lambda p: -len(re.sub(r"\{\d\}", "", p[0])))
    return fijos, patrones


def main():
    areas = {}
    for nombre in sorted(os.listdir(AQUI)):
        if nombre.endswith(".tsv"):
            areas.setdefault(re.split(r"[-.]", nombre)[0], []).append(nombre)
    for area, nombres in areas.items():
        fijos, patrones = {}, []
        for nombre in nombres:  # miembros.tsv + miembros-roles.tsv → en-miembros.js
            f, p = leer(os.path.join(AQUI, nombre))
            fijos.update(f)
            patrones = [x for x in patrones if x[0] not in dict(p)] + p
        patrones.sort(key=lambda p: -len(re.sub(r"\{\d\}", "", p[0])))
        dic = dict(fijos)
        for es, en in patrones:
            dic[es] = en
        nombre = ", ".join(nombres)
        js = ("/* Generado por i18n/fuentes/construir.py desde i18n/fuentes/" + nombre + ". No editar a mano. */\n"
              "SIMI_I18N.add(" + json.dumps(dic, ensure_ascii=False, indent=0) + ");\n")
        destino = os.path.join(SALIDA, "en-" + area + ".js")
        open(destino, "w", encoding="utf-8").write(js)
        print(f"{destino}: {len(fijos)} textos, {len(patrones)} patrones")


if __name__ == "__main__":
    main()
