from setuptools import setup

setup(
    name="OctoPrint-MojeOvladani",
    version="1.8.0",
    description="Touch-friendly control panel for OctoPrint (15 languages)",
    url="https://github.com/Kazivalek/OctoPrint-MojeOvladani",
    author="Kazivalek",
    license="AGPLv3",
    packages=["octoprint_ovladani"],
    include_package_data=True,
    package_data={"octoprint_ovladani": ["static/js/*.js", "static/css/*.css"]},
    zip_safe=False,
    python_requires=">=3.7,<4",
    install_requires=["OctoPrint"],
    entry_points={"octoprint.plugin": ["ovladani = octoprint_ovladani"]},
)
