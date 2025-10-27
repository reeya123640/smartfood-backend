 // server.js - These are the instructions for our SmartFood robot!

// 1. Get the tools from the toolbox
const express = require('express');    // The road-building toolbox
const fetch = require('node-fetch');   // The telephone (for making external HTTP requests)
const cors = require('cors');          // The special pass (for allowing requests from different origins)
const path = require('path');          // A tool to find files and build file paths

// 2. Make our robot an 'app' that can do things
//    Our robot will listen on this special number (like a house number)
//    It will try to use a number from the environment first, but if not found, it uses 5000 (or your chosen port).
//    Let's stick to 5000 as per your error, assuming you'll resolve the port conflict or kill the other process.
const PORT = process.env.PORT || 5000; // Using 5000 as in your error, but consider 3000/8080 if conflicts persist.
const app = express();

// 3. Tell the robot to use the special pass so it can talk to everyone
app.use(cors());

// 4. Tell the robot where to find our game pictures (HTML, CSS, JS)
//    It will look inside the 'public' folder for them.
app.use(express.static(path.join(__dirname, 'public')));

// 5. Tell the robot how to get food info from the big OpenFoodFacts robot
app.get('/api/product/:barcode', async (req, res) => {
    const barcode = req.params.barcode; // Get the food's ID number

    // Log the incoming request for debugging
    console.log(`Received API request for barcode: ${barcode}`);

    // Validate barcode input (basic check)
    if (!barcode || !/^\d+$/.test(barcode)) {
        console.warn(`Invalid barcode received: ${barcode}`);
        return res.status(400).json({ error: 'Invalid barcode format. Please provide a numeric barcode.' });
    }

    // Use the telephone to call the OpenFoodFacts robot
    const openFoodFactsUrl = `https://world.openfoodfacts.org/api/v0/product/${barcode}.json`;
    console.log(`Calling OpenFoodFacts API: ${openFoodFactsUrl}`); // Log the URL being called

    try {
        const response = await fetch(openFoodFactsUrl); // Wait for the call to finish
        
        // IMPORTANT IMPROVEMENT: Check the HTTP status first
        if (!response.ok) { // If the HTTP response status is not 2xx (e.g., 404, 500)
            console.error(`Error from OpenFoodFacts API for barcode ${barcode}: HTTP status ${response.status} - ${response.statusText}`);
            // Attempt to parse JSON error message from the API if available
            let errorDetails = `HTTP status ${response.status}`;
            try {
                const errorJson = await response.json();
                errorDetails = errorJson.status_verbose || JSON.stringify(errorJson);
            } catch (jsonError) {
                // If the response isn't JSON, just use the status text
            }
            return res.status(response.status).json({ 
                error: 'Could not get food data from big robot', 
                details: errorDetails 
            });
        }
        
        const data = await response.json(); // Get the food info back
        
        // IMPORTANT IMPROVEMENT: Check the OpenFoodFacts API's internal status (their 'status' field)
        // The OpenFoodFacts API often returns HTTP 200 even if the product isn't found,
        // but sets a 'status' field in the JSON to 0 or provides a 'status_verbose'.
        if (data.status === 0 || data.status_verbose === "no code or product found") {
            console.warn(`Product not found in OpenFoodFacts for barcode: ${barcode}`);
            return res.status(404).json({ 
                error: 'Product not found in OpenFoodFacts database.', 
                details: data.status_verbose 
            });
        }

        console.log(`Successfully fetched data for barcode ${barcode}.`);
        res.json(data); // Send the food info to our game screen

    } catch (error) {
        console.error('Oops, something went wrong with the robot call:', error);
        res.status(500).json({ 
            error: 'Robot got confused trying to find food info (network or internal error).',
            details: error.message // Provide more detail about the error
        });
    }
});

// 6. If someone asks for something else, just show them our main game screen (frontend)
//    This route should come AFTER all specific API routes.
app.get(/.*/, (req, res) => {
res.sendFile(path.join(__dirname, 'public', 'index.html'));
});


// 7. Tell the robot to start working and tell us its house number
app.listen(PORT, () => {
    console.log(`Our SmartFood robot is awake and listening on: http://localhost:${PORT}`);
    console.log('To stop the server, press Ctrl+C');
});