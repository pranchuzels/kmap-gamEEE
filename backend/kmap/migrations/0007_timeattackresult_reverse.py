from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("kmap", "0006_ranked_sessions"),
    ]

    operations = [
        migrations.AddField(
            model_name="timeattackresult",
            name="reverse",
            field=models.BooleanField(default=False, db_default=False),
        ),
    ]
